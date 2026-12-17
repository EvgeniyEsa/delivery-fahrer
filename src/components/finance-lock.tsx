"use client"

import { useActionState, useState } from "react"
import { startAuthentication } from "@simplewebauthn/browser"

import { beginFinanceFingerprint, finishFinanceFingerprint, openFinanceReport } from "@/app/(dashboard)/finance/actions"
import { PasswordField } from "@/components/password-field"
import { financeLockOffersFingerprint } from "@/lib/finance-fingerprint"

export function FinanceLock() {
  const [state, action, pending] = useActionState(openFinanceReport, null)
  const [fingerprintError, setFingerprintError] = useState("")
  const [fingerprintPending, setFingerprintPending] = useState(false)

  return (
    <form action={action} className="mx-auto flex w-full max-w-sm flex-col gap-4 py-16">
      <h1 className="text-2xl font-semibold tracking-tight">Finanzbericht</h1>
      <label className="flex flex-col gap-2 text-sm">
        Passwort
        <PasswordField
          name="password"
          showLabel="Passwort zeigen"
          hideLabel="Passwort verbergen"
          autoComplete="current-password"
          required
        />
      </label>
      {state?.error ? <p className="text-sm text-red-600">{state.error}</p> : null}
      <button
        type="submit"
        disabled={pending || fingerprintPending}
        className="h-12 rounded-lg bg-foreground text-sm font-medium text-background disabled:opacity-60"
      >
        Öffnen
      </button>
      {financeLockOffersFingerprint() ? (
        <button
          type="button"
          disabled={pending || fingerprintPending}
          onClick={() => {
            setFingerprintError("")
            setFingerprintPending(true)
            void openWithFingerprint()
              .then((message) => {
                if (message) setFingerprintError(message)
              })
              .finally(() => setFingerprintPending(false))
          }}
          className="h-12 rounded-lg text-sm font-medium ring-1 ring-foreground/20 disabled:opacity-60"
        >
          {fingerprintPending ? "Fingerabdruck…" : "Mit Fingerabdruck öffnen"}
        </button>
      ) : null}
      {fingerprintError ? <p className="text-sm text-red-600">{fingerprintError}</p> : null}
    </form>
  )
}

async function openWithFingerprint() {
  const started = await beginFinanceFingerprint()
  if (!started.ok) return started.error
  try {
    const credential = await startAuthentication({ optionsJSON: started.options })
    const finished = await finishFinanceFingerprint(credential)
    if (!finished.ok) return finished.error
    window.location.assign("/finance")
    return ""
  } catch {
    return "Fingerabdruck nicht bestätigt."
  }
}
