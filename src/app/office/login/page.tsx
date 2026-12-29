import type { Metadata } from "next"
import { connection } from "next/server"
import { redirect } from "next/navigation"
import { Suspense } from "react"
import QRCode from "qrcode"

import { OfficeLoginForm } from "@/components/office-login-form"
import {
  officeAfterLogin,
  officeFingerprintHref,
  officeLoginNext,
  officeMailManifestActive,
} from "@/lib/office-mail-return"
import { officeHasPassword, officeIsProtected, readOfficeAuth } from "@/lib/office-store"
import { hasOfficeSession } from "@/lib/office-session"
import { totpAuthUrl } from "@/lib/totp"

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>
}): Promise<Metadata> {
  const params = await searchParams
  if (!officeMailManifestActive(officeLoginNext(params.next))) return {}
  return {
    title: "Почта",
    applicationName: "Почта",
    description: "Ящики broetli.com",
    manifest: "/mail.webmanifest",
    appleWebApp: {
      capable: true,
      title: "Почта",
      statusBarStyle: "default",
    },
  }
}

export default function OfficeLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ reset?: string | string[]; next?: string | string[] }>
}) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-4 py-10">
      <Suspense fallback={<p className="text-muted-foreground">Проверяем вход…</p>}>
        <Login searchParams={searchParams} />
      </Suspense>
    </main>
  )
}

async function Login({
  searchParams,
}: {
  searchParams: Promise<{ reset?: string | string[]; next?: string | string[] }>
}) {
  await connection()
  const params = await searchParams
  const reset = Array.isArray(params.reset) ? params.reset[0] : params.reset
  const next = officeLoginNext(params.next)
  const afterLogin = officeAfterLogin(next)
  const record = await readOfficeAuth()
  if (!record || !officeIsProtected(record)) redirect("/office/setup")
  if (await hasOfficeSession()) redirect(afterLogin)
  const qr = await QRCode.toDataURL(totpAuthUrl(record.totpSecret), { margin: 1, width: 240 })
  const hasPassword = officeHasPassword(record)
  const fromMail = officeMailManifestActive(next)
  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">{fromMail ? "Почта" : "Админка"}</h1>
        <p className="text-sm text-muted-foreground">
          {hasPassword
            ? fromMail
              ? "Войдите почтой, паролем и кодом из Google Authenticator. После входа откроются ящики."
              : "Войдите почтой, паролем и кодом из Google Authenticator. Пароль меняется раз в год. Если отпечаток уже добавлен на этом телефоне, можно войти им."
            : "Задайте почту и пароль: 12 знаков и хотя бы один спецсимвол. Код из Google Authenticator нужен при каждом входе. Отпечаток добавите сразу после входа."}
        </p>
      </div>
      {reset === "1" ? <p className="text-sm">Das Passwort ist geändert. Bitte melden Sie sich erneut an.</p> : null}
      <OfficeLoginForm
        hasPassword={hasPassword}
        login={record.login}
        hasFingerprint={record.passkeys.length > 0}
        qr={qr}
        afterLogin={afterLogin}
        fingerprintHref={officeFingerprintHref(next)}
        forgotHref={fromMail ? "/office/forgot?next=/mail" : "/office/forgot"}
      />
    </>
  )
}
