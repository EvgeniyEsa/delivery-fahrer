"use client"

import { useActionState } from "react"
import Link from "next/link"

import { PasswordField } from "@/components/password-field"
import { buttonVariants } from "@/components/ui/button"
import { cn } from "cn"

type RequestState = { sent: true } | { error: string } | null
type ChooseState = { error: string } | null

export function ResetRequestForm({
  action,
  emailLabel,
  button,
  pendingLabel,
  sentText,
  backHref,
  backLabel,
}: {
  action: (state: RequestState, formData: FormData) => Promise<RequestState>
  emailLabel: string
  button: string
  pendingLabel: string
  sentText: string
  backHref: string
  backLabel: string
}) {
  const [state, formAction, pending] = useActionState(action, null)
  if (state && "sent" in state) {
    return (
      <div className="flex flex-col gap-4">
        <p className="text-sm">{sentText}</p>
        <Link href={backHref} className="text-sm text-muted-foreground underline">
          {backLabel}
        </Link>
      </div>
    )
  }

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1.5 text-sm">
        {emailLabel}
        <input
          name="login"
          type="email"
          autoComplete="username"
          required
          className="h-12 w-full rounded-lg border border-input bg-transparent px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        />
      </label>
      {state && "error" in state ? <p className="text-sm text-destructive">{state.error}</p> : null}
      <button type="submit" className={cn(buttonVariants({ size: "lg" }), "h-12 w-full text-base")} disabled={pending}>
        {pending ? pendingLabel : button}
      </button>
      <Link href={backHref} className="text-center text-sm text-muted-foreground underline">
        {backLabel}
      </Link>
    </form>
  )
}

export function ResetChooseForm({
  action,
  token,
  passwordLabel,
  againLabel,
  button,
  pendingLabel,
  minLength = 8,
  showLabel = "Passwort anzeigen",
  hideLabel = "Passwort verbergen",
}: {
  action: (state: ChooseState, formData: FormData) => Promise<ChooseState>
  token: string
  passwordLabel: string
  againLabel: string
  button: string
  pendingLabel: string
  minLength?: number
  showLabel?: string
  hideLabel?: string
}) {
  const [state, formAction, pending] = useActionState(action, null)
  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="token" value={token} />
      <label className="flex flex-col gap-1.5 text-sm">
        {passwordLabel}
        <PasswordField
          name="password"
          autoComplete="new-password"
          minLength={minLength}
          required
          showLabel={showLabel}
          hideLabel={hideLabel}
        />
      </label>
      <label className="flex flex-col gap-1.5 text-sm">
        {againLabel}
        <PasswordField
          name="again"
          autoComplete="new-password"
          minLength={minLength}
          required
          showLabel={showLabel}
          hideLabel={hideLabel}
        />
      </label>
      {state?.error ? <p className="text-sm text-destructive">{state.error}</p> : null}
      <button type="submit" className={cn(buttonVariants({ size: "lg" }), "h-12 w-full text-base")} disabled={pending}>
        {pending ? pendingLabel : button}
      </button>
    </form>
  )
}
