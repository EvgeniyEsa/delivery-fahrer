"use client"

import { useActionState } from "react"

import { loginPrinten, type PrintenLoginState } from "@/app/printen/actions"
import { PasswordField } from "@/components/password-field"
import { Button } from "@/components/ui/button"

export function PrintenLoginForm() {
  const [state, action, pending] = useActionState(loginPrinten, null as PrintenLoginState)

  return (
    <form action={action} className="flex flex-col gap-3">
      <label className="flex flex-col gap-1 text-sm">
        Логин
        <input
          name="name"
          defaultValue="tarasbulba@proatli.com"
          required
          autoComplete="username"
          className="h-12 rounded-lg border bg-background px-3 text-base"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Пароль
        <PasswordField
          name="password"
          required
          autoComplete="current-password"
          showLabel="Показать пароль"
          hideLabel="Скрыть пароль"
        />
      </label>
      {state && !state.ok ? <p className="text-sm text-destructive">{state.error}</p> : null}
      <Button type="submit" className="h-12 text-base" disabled={pending}>
        {pending ? "Входим…" : "Войти"}
      </Button>
    </form>
  )
}
