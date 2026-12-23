"use client"

import { useActionState } from "react"

import { openWichtige } from "@/app/(dashboard)/finance/actions"
import { PasswordField } from "@/components/password-field"
import { WICHTIGE_TITLE } from "@/lib/wichtige"

export function WichtigeLock() {
  const [state, action, pending] = useActionState(openWichtige, null)
  return (
    <form action={action} className="mx-auto flex w-full max-w-sm flex-col gap-4 py-10">
      <h1 className="text-2xl font-semibold tracking-tight">{WICHTIGE_TITLE}</h1>
      <p className="text-sm text-muted-foreground">Dieser Bereich ist mit dem Passwort von Finanzbericht geschützt.</p>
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
        disabled={pending}
        className="h-12 rounded-lg bg-foreground text-sm font-medium text-background disabled:opacity-60"
      >
        Öffnen
      </button>
    </form>
  )
}
