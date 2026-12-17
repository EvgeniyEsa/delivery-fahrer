"use client"

import { useActionState, useState } from "react"
import { Settings } from "lucide-react"

import { loginDriver } from "@/app/driver/login/actions"
import { DriverSettingsControls, useDriverPhrase } from "@/components/driver-prefs"
import { PasswordField } from "@/components/password-field"
import { buttonVariants } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "cn"

export function DriverLoginForm() {
  const [error, action, pending] = useActionState(loginDriver, null)
  const { t } = useDriverPhrase()
  const [open, setOpen] = useState(false)

  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-end">
        <button
          type="button"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground"
          aria-expanded={open}
          onClick={() => setOpen((current) => !current)}
        >
          <Settings className="size-4" />
          {t("settings")}
        </button>
      </div>
      {open ? <DriverSettingsControls /> : null}
      <form action={action} className="flex flex-col gap-4">
        <label className="flex flex-col gap-1.5 text-sm">
          {t("namePlaceholder")}
          <Input
            name="login"
            autoComplete="username"
            autoCapitalize="none"
            required
            className="h-12 text-base"
          />
        </label>
        <label className="flex flex-col gap-1.5 text-sm">
          {t("password")}
          <PasswordField
            name="password"
            autoComplete="current-password"
            required
            showLabel={t("showPassword")}
            hideLabel={t("hidePassword")}
          />
        </label>
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        <button
          type="submit"
          className={cn(buttonVariants({ size: "lg" }), "h-12 w-full text-base")}
          disabled={pending}
        >
          {pending ? "…" : t("signIn")}
        </button>
      </form>
    </div>
  )
}
