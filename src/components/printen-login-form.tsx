"use client"

import { useActionState } from "react"

import { loginPrinten, type PrintenLoginState } from "@/app/printen/actions"
import { Button } from "@/components/ui/button"

export function PrintenLoginForm() {
  const [state, action, pending] = useActionState(loginPrinten, null as PrintenLoginState)

  return (
    <form action={action} className="flex flex-col gap-3">
      <label className="flex flex-col gap-1 text-sm">
        Имя
        <input name="name" required autoComplete="username" className="h-11 rounded-lg border bg-background px-3" />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Пароль
        <input
          name="password"
          type="password"
          required
          autoComplete="current-password"
          className="h-11 rounded-lg border bg-background px-3"
        />
      </label>
      {state && !state.ok ? <p className="text-sm text-destructive">{state.error}</p> : null}
      <Button type="submit" className="h-11" disabled={pending}>
        {pending ? "Входим…" : "Войти"}
      </Button>
    </form>
  )
}
