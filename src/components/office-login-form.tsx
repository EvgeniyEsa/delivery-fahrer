"use client"

import { useActionState, useEffect, useState } from "react"
import Link from "next/link"
import { startAuthentication } from "@simplewebauthn/browser"

import {
  beginOfficeFingerprintLogin,
  finishOfficeFingerprintLogin,
  loginOfficeWithPassword,
} from "@/app/office/actions"
import { PasswordField } from "@/components/password-field"
import { buttonVariants } from "@/components/ui/button"
import {
  OFFICE_LOGIN_WARN,
  OFFICE_LOGIN_WARN_TEXT,
  OFFICE_LOGIN_WARN_TITLE,
} from "@/lib/office-login-guard"
import { markOfficeTab } from "@/lib/office-tab"
import { cn } from "cn"

export function OfficeLoginForm({
  hasPassword,
  login,
  hasFingerprint,
  qr,
  afterLogin = "/dashboard",
  fingerprintHref = "/office/fingerprint",
  forgotHref = "/office/forgot",
}: {
  hasPassword: boolean
  login: string
  hasFingerprint: boolean
  qr: string
  afterLogin?: string
  fingerprintHref?: string
  forgotHref?: string
}) {
  const [error, action, pending] = useActionState(loginOfficeWithPassword, null)
  const [fingerprintError, setFingerprintError] = useState("")
  const [fingerprintPending, setFingerprintPending] = useState(false)
  const [warnOpen, setWarnOpen] = useState(false)
  const signedIn = error === "signed-in" || error === "add-fingerprint"
  const warned = error === OFFICE_LOGIN_WARN

  useEffect(() => {
    if (error === "signed-in") window.location.assign(afterLogin)
    if (error === "add-fingerprint") window.location.assign(fingerprintHref)
    if (error === OFFICE_LOGIN_WARN) setWarnOpen(true)
  }, [afterLogin, error, fingerprintHref])

  return (
    <div className="flex flex-col gap-4">
      <form
        action={action}
        className="flex flex-col gap-4"
        onSubmit={() => {
          try {
            markOfficeTab()
          } catch {
            // Opening the admin over the plain network address must still send the form.
          }
        }}
      >
        <label className="flex flex-col gap-1.5 text-sm">
          Почта
          <input
            name="login"
            type="email"
            autoComplete="username"
            defaultValue={login}
            required
            className="h-12 w-full rounded-lg border border-input bg-transparent px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          />
        </label>
        <label className="flex flex-col gap-1.5 text-sm">
          Пароль
          <PasswordField
            name="password"
            autoComplete={hasPassword ? "current-password" : "new-password"}
            minLength={hasPassword ? undefined : 12}
            required
            showLabel="Показать пароль"
            hideLabel="Скрыть пароль"
          />
        </label>
        {hasPassword ? null : (
          <p className="text-sm text-muted-foreground">12 знаков и хотя бы один знак, который не буква и не цифра.</p>
        )}
        {hasPassword ? (
          <Link href={forgotHref} className="-mt-2 text-sm text-muted-foreground underline">
            Passwort vergessen
          </Link>
        ) : null}
        <label className="flex flex-col gap-1.5 text-sm">
          6 цифр из Google Authenticator
          <input
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            required
            className="h-12 w-full rounded-lg border border-input bg-transparent px-2.5 text-center text-2xl tracking-[0.3em] outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          />
        </label>
        {error && !signedIn && !warned ? <p className="text-sm text-destructive">{error}</p> : null}
        <button
          type="submit"
          className={cn(buttonVariants({ size: "lg" }), "h-12 w-full text-base")}
          disabled={pending || signedIn}
        >
          {pending || signedIn ? "Проверяем…" : hasPassword ? "Войти" : "Сохранить и войти"}
        </button>
      </form>
      {hasFingerprint ? (
        <button
          type="button"
          className={cn(buttonVariants({ size: "lg", variant: "outline" }), "h-12 w-full text-base")}
          disabled={fingerprintPending || signedIn}
          onClick={() => {
            setFingerprintError("")
            setFingerprintPending(true)
            void signInWithFingerprint(afterLogin)
              .then((message) => {
                if (message) setFingerprintError(message)
              })
              .finally(() => setFingerprintPending(false))
          }}
        >
          {fingerprintPending ? "Ждём отпечаток…" : "Войти по отпечатку"}
        </button>
      ) : null}
      {fingerprintError ? <p className="text-sm text-destructive">{fingerprintError}</p> : null}
      {warnOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 px-4">
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="office-login-warn-title"
            aria-describedby="office-login-warn-text"
            className="w-full max-w-md rounded-2xl border-2 border-red-600 bg-zinc-950 p-6 text-white shadow-2xl"
          >
            <p id="office-login-warn-title" className="text-2xl font-semibold tracking-tight text-red-500">
              {OFFICE_LOGIN_WARN_TITLE}
            </p>
            <p id="office-login-warn-text" className="mt-3 text-base leading-6 text-zinc-100">
              {OFFICE_LOGIN_WARN_TEXT}
            </p>
            <button
              type="button"
              className={cn(buttonVariants({ size: "lg" }), "mt-6 h-12 w-full bg-red-600 text-base text-white hover:bg-red-500")}
              onClick={() => setWarnOpen(false)}
            >
              Закрыть
            </button>
          </div>
        </div>
      ) : null}
      <details className="text-sm text-muted-foreground">
        <summary className="cursor-pointer">Код из Google Authenticator</summary>
        <img src={qr} alt="" className="mx-auto mt-3 size-52 rounded-xl bg-white p-2" />
      </details>
    </div>
  )
}

async function signInWithFingerprint(afterLogin: string) {
  try {
    markOfficeTab()
  } catch {
    // The fingerprint prompt can still continue.
  }
  const started = await beginOfficeFingerprintLogin()
  if (!started.ok) return started.error
  try {
    const credential = await startAuthentication({ optionsJSON: started.options })
    const finished = await finishOfficeFingerprintLogin(credential)
    if (!finished.ok) return finished.error
    window.location.assign(afterLogin)
    return ""
  } catch {
    return "Отпечаток не подтверждён."
  }
}
