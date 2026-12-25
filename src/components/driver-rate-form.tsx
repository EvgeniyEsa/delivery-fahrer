"use client"

import { useState } from "react"

import { buttonVariants } from "@/components/ui/button"
import { rateButtonLabel } from "@/lib/saved-rate-button"
import { cn } from "cn"

export function DriverRateForm({
  action,
  name,
  label,
  saved,
}: {
  action: (formData: FormData) => void | Promise<void>
  name: string
  label: string
  saved: string
}) {
  const [value, setValue] = useState(saved)
  const button = rateButtonLabel(saved, value)

  return (
    <form action={action} className="flex flex-wrap items-end gap-3">
      <label className="flex min-w-40 flex-1 flex-col gap-1 text-sm">
        {label}
        <input
          name={name}
          inputMode="decimal"
          autoComplete="off"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder="не задана"
          className="h-11 rounded-lg border bg-background px-3 text-base tabular-nums"
        />
      </label>
      <button className={cn(buttonVariants(), "h-11")}>{button}</button>
    </form>
  )
}
