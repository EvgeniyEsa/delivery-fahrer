"use client"

import { useEffect, useState } from "react"
import { Settings } from "lucide-react"

import { DriverSettingsControls, useDriverPhrase } from "@/components/driver-prefs"
import type { DriverHome } from "@/lib/driver-home"
import { driveMinutes, formatDriveSpan, formatPayEuro, type BonusKind, type DriverDayStat } from "@/lib/driver-pay-math"
import { spanStamps } from "@/lib/driver-time"
import { readDeliveries } from "@/lib/tour-device"

export function DriverHeader({
  day,
  home,
  today,
  tipAmount,
  settingsOpen,
  stops,
  startedAt,
  untilAt,
  bonuses,
  points,
  history,
}: {
  day: string
  home: DriverHome
  today: boolean
  tipAmount: string
  settingsOpen: boolean
  stops: { id: string; deliveredAt: string | null }[]
  startedAt: string | null
  untilAt: string | null
  bonuses: { id: string; kind: BonusKind; amount: number | null; note: string }[]
  points: number
  history: DriverDayStat[]
}) {
  const { t } = useDriverPhrase()
  const [open, setOpen] = useState(settingsOpen)
  const [localAt, setLocalAt] = useState<Record<string, string>>({})

  useEffect(() => {
    function sync() {
      const rows = readDeliveries(day)
      const next: Record<string, string> = {}
      for (const [id, row] of Object.entries(rows)) next[id] = row.at
      setLocalAt(next)
    }
    sync()
    window.addEventListener("tour-queue", sync)
    window.addEventListener("focus", sync)
    return () => {
      window.removeEventListener("tour-queue", sync)
      window.removeEventListener("focus", sync)
    }
  }, [day])

  const times = spanStamps(
    stops.flatMap((stop) => {
      const at = localAt[stop.id] || stop.deliveredAt
      return at ? [at] : []
    }),
    { at: startedAt, until: untilAt },
  )
  const minutes = driveMinutes(times)

  return (
    <header data-driver-chrome="" className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1">
      <p className="text-sm font-medium text-muted-foreground">Delivery Manager</p>
      <div className="flex items-center justify-self-end gap-3">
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
      <h1 className="text-3xl font-semibold tracking-tight">{t("driver")}</h1>
      <div className="justify-self-end text-right">
        <p className="text-sm font-medium leading-tight">{today ? t("tipToday") : t("tip")}</p>
        <p className="text-base font-semibold tabular-nums leading-tight">{tipAmount}</p>
      </div>
      {open ? (
        <div className="col-span-2 mt-2">
          <DriverSettingsControls
            home={{ day, home }}
            showLogout
            roadLabel={t("onTheRoad")}
            road={formatDriveSpan(minutes)}
            bonusesTitle={t("bonusesTitle")}
            bonuses={bonuses.map((bonus) => ({
              id: bonus.id,
              label: bonus.kind === "money" ? t("bonusMoney") : bonus.kind === "massage" ? t("bonusMassage") : t("bonusCar"),
              note: bonus.note,
              amount: bonus.kind === "money" && bonus.amount != null ? formatPayEuro(bonus.amount) : null,
            }))}
            pointsLabel={t("pointsLine")}
            points={points}
            history={history}
          />
        </div>
      ) : null}
    </header>
  )
}
