"use client"

import { useActionState } from "react"
import Link from "next/link"
import { LogIn } from "lucide-react"

import { loginB2b } from "@/app/order/login/actions"
import { PasswordField } from "@/components/password-field"
import { buttonVariants } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "cn"

export function B2bLoginForm({ next }: { next: string }) {
  const [error, action, pending] = useActionState(loginB2b, null)

  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="next" value={next} />
      <label className="flex flex-col gap-1.5 text-sm">
        E-Mail oder Name
        <Input
          name="login"
          type="text"
          autoComplete="username"
          autoCapitalize="none"
          required
          className="h-12 text-base"
        />
      </label>
      <label className="flex flex-col gap-1.5 text-sm">
        Passwort
        <PasswordField
          name="password"
          autoComplete="current-password"
          required
          showLabel="Passwort anzeigen"
          hideLabel="Passwort verbergen"
        />
      </label>
      <Link
        href={next ? `/order/forgot?next=${encodeURIComponent(next)}` : "/order/forgot"}
        className="-mt-2 text-sm text-muted-foreground underline"
      >
        Passwort vergessen
      </Link>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <button
        type="submit"
        title="Anmelden"
        aria-label="Anmelden"
        className={cn(buttonVariants({ size: "lg" }), "mt-16 h-12 w-full gap-2 text-base")}
        disabled={pending}
      >
        {pending ? (
          "…"
        ) : (
          <>
            <LogIn aria-hidden className="size-4 shrink-0" />
            <span>Anmelden</span>
          </>
        )}
      </button>
    </form>
  )
}
