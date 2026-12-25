"use client"

import { useEffect, useState } from "react"

import { DriverPhoto } from "@/components/driver-photo"
import { Button } from "@/components/ui/button"
import { BAKERY_COLOR, type DriverBakery } from "@/lib/product-photos"
import { looseKey } from "@/lib/printen-invoice"
import { useDriverPhrase } from "@/components/driver-prefs"
import type { PrintenPickupLine } from "@/lib/printen-pickup"
import { cn } from "cn"

const STORAGE = "printen-warehouse-taken"
const BAKERIES = ["Heidbüchel", "Moss", "Kockartz"]

export function PrintenDriverList({ lines }: { lines: PrintenPickupLine[] }) {
  const [taken, setTaken] = useState<string[]>([])
  const { t } = useDriverPhrase()

  useEffect(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE) ?? "[]")
      setTaken(Array.isArray(parsed) ? parsed.filter((item) => typeof item === "string") : [])
    } catch {
      setTaken([])
    }
  }, [])

  function toggle(key: string) {
    setTaken((current) => {
      const next = current.includes(key) ? current.filter((item) => item !== key) : [...current, key]
      localStorage.setItem(STORAGE, JSON.stringify(next))
      return next
    })
  }

  if (lines.length === 0) {
    return (
      <p data-driver-printen="" className="rounded-xl bg-card px-4 py-6 text-sm text-muted-foreground ring-1 ring-foreground/10">
        {t("printenEmpty")}
      </p>
    )
  }

  const groups = groupLines(lines)

  return (
    <div data-driver-printen="" className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        {t("printenIntro")}
      </p>
      {groups.map((group) => {
        const warehouse = group.lines.filter((line) => line.fromStock > 0)
        const bakery = group.lines.filter((line) => line.missing + line.refill > 0)
        const color = isBakery(group.party) ? BAKERY_COLOR[group.party] : "bg-card"
        return (
          <section key={group.party || "ohne"} className={cn("rounded-xl px-4 py-3 text-neutral-950 ring-1 ring-foreground/10", color)}>
            <h2 className="text-lg font-semibold">{group.party || t("bakeryUnknown")}</h2>
            {warehouse.length > 0 ? (
              <div className="mt-3 flex flex-col gap-3">
                <h3 className="text-sm font-semibold">{t("fromStock")}</h3>
                {warehouse.map((line) => {
                  const key = takenKey(line)
                  const marked = taken.includes(key)
                  return (
                    <div key={`lager-${key}`} className="flex items-center gap-3">
                      <DriverPhoto name={line.item} src={line.image} compact />
                      <span lang="de" dir="auto" className="min-w-0 flex-1 text-lg font-medium">{line.item}</span>
                      <span className="text-lg font-semibold tabular-nums">× {line.fromStock}</span>
                      <Button type="button" size="sm" variant={marked ? "default" : "outline"} aria-pressed={marked} onClick={() => toggle(key)}>
                        {marked ? t("taken") : t("take")}
                      </Button>
                    </div>
                  )
                })}
              </div>
            ) : null}
            {bakery.length > 0 ? (
              <div className="mt-4 flex flex-col gap-3">
                <h3 className="text-sm font-semibold">{t("pickupBakery")}</h3>
                {bakery.map((line) => {
                  const pickup = line.missing + line.refill
                  return (
                    <div key={`bakery-${takenKey(line)}`} className="flex items-center gap-3">
                      <DriverPhoto name={line.item} src={line.image} compact />
                      <span lang="de" dir="auto" className="min-w-0 flex-1 text-lg font-medium">{line.item}</span>
                      <span className="text-right text-lg font-semibold tabular-nums">
                        × {pickup}
                        {line.missing > 0 ? (
                          <span className="block text-sm font-medium">{t("bakeryForTour", { count: line.missing })}</span>
                        ) : null}
                        {line.refill > 0 ? (
                          <span className="block text-sm font-medium">{t("bakeryForShelf", { count: line.refill })}</span>
                        ) : null}
                      </span>
                    </div>
                  )
                })}
              </div>
            ) : null}
          </section>
        )
      })}
    </div>
  )
}

function groupLines(lines: PrintenPickupLine[]) {
  const known = BAKERIES.flatMap((party) => {
    const rows = lines.filter((line) => line.party === party)
    return rows.length > 0 ? [{ party, lines: rows }] : []
  })
  const rest = lines.filter((line) => !isBakery(line.party))
  const parties = [...new Set(rest.map((line) => line.party))]
  return [
    ...known,
    ...parties.map((party) => ({ party, lines: rest.filter((line) => line.party === party) })),
  ]
}

function isBakery(party: string): party is DriverBakery {
  return party === "Heidbüchel" || party === "Moss" || party === "Kockartz"
}

function takenKey(line: PrintenPickupLine) {
  return `${line.party}|${looseKey(line.item)}|${line.fromStock}`
}
