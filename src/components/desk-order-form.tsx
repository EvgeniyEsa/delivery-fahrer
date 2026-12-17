"use client"

import { Fragment, useState } from "react"
import { useActionState } from "react"

import { savePrintenOrder, type PrintenOrderState } from "@/app/printen/actions"
import { DriverPhoto } from "@/components/driver-photo"
import { Button } from "@/components/ui/button"
import { bakeriesInLines, deliveryLabel } from "@/lib/delivery-bakeries"

type Roll = {
  id: string
  name: string
  image: string
  group: string
  sku: string
  bakery: string
}

export function DeskOrderForm({
  subscriberId,
  day,
  dayLabel,
  rolls,
  saved,
  closedBakeries,
  closedMessages,
  deliveryPrice,
  paused,
  closedDay,
}: {
  subscriberId: string
  day: string
  dayLabel: string
  rolls: Roll[]
  saved: Record<string, number>
  closedBakeries: string[]
  closedMessages: Record<string, string>
  deliveryPrice: number | null
  paused: boolean
  closedDay: boolean
}) {
  const [state, action, pending] = useActionState(savePrintenOrder, null as PrintenOrderState)
  const [quantities, setQuantities] = useState(saved)
  const bakeries = [...new Set(rolls.flatMap((roll) => (roll.bakery ? [roll.bakery] : [])))]
  const closed = new Set(closedBakeries)
  const firstOpen = bakeries.find((name) => !closed.has(name)) ?? bakeries[0] ?? ""
  const [bakery, setBakery] = useState(firstOpen)
  const visible = bakery ? rolls.filter((roll) => roll.bakery === bakery) : rolls
  const locked = paused || closedDay
  const units = bakeriesInLines(
    rolls.flatMap((roll) => {
      const quantity = quantities[roll.id] ?? 0
      if (quantity <= 0) return []
      return [{ name: roll.name, article: roll.sku, quantity, bakery: roll.bakery }]
    }),
  ).length

  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="subscriber" value={subscriberId} />
      <input type="hidden" name="day" value={day} />
      {rolls
        .filter((roll) => bakery && roll.bakery !== bakery)
        .map((roll) => (
          <input key={roll.id} type="hidden" name={`qty-${roll.id}`} value={quantities[roll.id] ?? 0} />
        ))}
      {bakeries.length > 1 ? (
        <div className="grid grid-cols-3 gap-2">
          {bakeries.map((name) => (
            <button
              key={name}
              type="button"
              onClick={() => setBakery(name)}
              className={`h-11 rounded-xl border text-sm font-medium ${bakery === name ? "bg-primary text-primary-foreground" : "bg-background"}`}
            >
              {name}
            </button>
          ))}
        </div>
      ) : null}
      <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
        <table className="w-full text-left">
          <thead className="bg-muted/60 text-sm">
            <tr>
              <th className="px-3 py-3 font-medium">Artikel</th>
              <th className="px-3 py-3 text-right font-medium">Menge</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((roll, index) => (
              <Fragment key={roll.id}>
                {index === 0 || visible[index - 1]?.group !== roll.group ? (
                  <tr className="border-t bg-muted/40">
                    <td className="px-3 py-2 text-sm font-semibold" colSpan={2}>
                      {roll.group}
                    </td>
                  </tr>
                ) : null}
                <tr className="border-t">
                  <td className="px-3 py-3" colSpan={2}>
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex items-center gap-3">
                        <DriverPhoto src={roll.image} name={roll.name} box="size-16" />
                        <span className="font-medium">{roll.name}</span>
                      </div>
                      <QuantityStepper
                        name={`qty-${roll.id}`}
                        label={roll.name}
                        value={quantities[roll.id] ?? 0}
                        locked={locked || closed.has(roll.bakery)}
                        onChange={(quantity) => setQuantities((current) => ({ ...current, [roll.id]: quantity }))}
                      />
                    </div>
                  </td>
                </tr>
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <p className="rounded-xl bg-sky-100 px-4 py-3 text-sky-950">{deliveryLabel(deliveryPrice, units)}</p>
      {bakery && closed.has(bakery) && closedMessages[bakery] ? (
        <p className="rounded-xl bg-amber-100 px-4 py-3 text-amber-950">{closedMessages[bakery]}</p>
      ) : null}
      {paused ? <p className="rounded-xl bg-amber-100 px-4 py-3 text-amber-950">Das Abo ist an diesem Tag pausiert.</p> : null}
      {closedDay ? (
        <p className="rounded-xl bg-amber-100 px-4 py-3 text-amber-950">An diesem Tag ist geschlossen. Eine Bestellung ist nicht möglich.</p>
      ) : null}
      {state?.ok ? (
        <p role="status" className="rounded-xl bg-green-100 px-4 py-3 text-green-950">
          {state.changed ? `Bestellung gespeichert. Wir liefern am ${state.dayLabel}: ${state.pieces} Stück.` : "Die Mengen sind unverändert."}
        </p>
      ) : null}
      {state && !state.ok ? (
        <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-destructive">
          {state.error}
        </p>
      ) : null}
      <Button type="submit" size="lg" className="h-12 w-full text-base" disabled={pending || locked}>
        {pending ? "Wird gespeichert…" : locked ? "Bestellung geschlossen" : "Bestellung speichern"}
      </Button>
      <p className="text-sm text-muted-foreground">{dayLabel}</p>
    </form>
  )
}

function QuantityStepper({
  name,
  label,
  value,
  locked,
  onChange,
}: {
  name: string
  label: string
  value: number
  locked: boolean
  onChange: (quantity: number) => void
}) {
  function setQuantity(next: number) {
    if (locked || !Number.isInteger(next)) return
    onChange(Math.min(999, Math.max(0, next)))
  }

  return (
    <div className={`ml-auto flex items-center justify-end gap-2 ${locked ? "opacity-60" : ""}`}>
      <button
        type="button"
        aria-label={`${label} weniger`}
        disabled={locked || value <= 0}
        onClick={() => setQuantity(value - 1)}
        className="size-14 shrink-0 rounded-xl border bg-background text-3xl leading-none disabled:opacity-40"
      >
        −
      </button>
      <input
        name={name}
        value={value === 0 ? "" : String(value)}
        inputMode="numeric"
        readOnly={locked}
        aria-label={`Menge ${label}`}
        onChange={(event) => {
          const raw = event.target.value.trim()
          if (raw === "") {
            setQuantity(0)
            return
          }
          if (!/^\d{1,3}$/.test(raw)) return
          setQuantity(Number(raw))
        }}
        className="h-14 w-16 rounded-xl border bg-background text-center text-xl tabular-nums"
      />
      <button
        type="button"
        aria-label={`${label} mehr`}
        disabled={locked}
        onClick={() => setQuantity(value + 1)}
        className="size-14 shrink-0 rounded-xl border bg-background text-3xl leading-none disabled:opacity-40"
      >
        +
      </button>
    </div>
  )
}
