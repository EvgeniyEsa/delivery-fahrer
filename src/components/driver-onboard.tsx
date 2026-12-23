"use client"

import { useEffect, useState } from "react"

import { useCollectedOnRoad } from "@/components/collected-goods"
import { useDriverPhrase } from "@/components/driver-prefs"
import { buttonVariants } from "@/components/ui/button"
import { cn } from "cn"

const KEY = "driver-onboard"

export function DriverOnboard({ empty = false }: { empty?: boolean }) {
  const { t } = useDriverPhrase()
  const onRoad = useCollectedOnRoad()
  const [open, setOpen] = useState(false)

  useEffect(() => {
    try {
      setOpen(localStorage.getItem(KEY) !== "1")
    } catch {
      setOpen(true)
    }
  }, [])

  if (!open) return null

  return (
    <div data-driver-onboard="" data-driver-chrome="" className="rounded-2xl bg-card px-4 py-3 ring-1 ring-foreground/10">
      <p className="text-base font-semibold">{t("onboardTitle")}</p>
      <p className="mt-1 text-sm leading-snug">
        {empty ? t("onboardEmpty") : onRoad ? t("onboardStop") : t("onboardMorning")}
      </p>
      <button
        type="button"
        className={cn(buttonVariants({ size: "lg" }), "mt-3 h-11 w-full text-base")}
        onClick={() => {
          try {
            localStorage.setItem(KEY, "1")
          } catch {
            // The hint can stay closed for this visit.
          }
          setOpen(false)
        }}
      >
        {t("onboardOk")}
      </button>
    </div>
  )
}
