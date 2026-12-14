"use client"

import { useState, useTransition } from "react"

import { saveDriverDays } from "@/app/driver/actions"
import { addDays } from "@/lib/delivery-date"
import { cn } from "cn"

const HORIZON = 14

export function DriverDays({
  today,
  dates,
  chosen,
  locale,
  title,
  hint,
  pendingHint,
}: {
  today: string
  dates: string[]
  chosen: boolean
  locale: string
  title: string
  hint: string
  pendingHint: string
}) {
  const [picked, setPicked] = useState(dates)
  const [known, setKnown] = useState(chosen)
  const [pending, startTransition] = useTransition()
  const days = Array.from({ length: HORIZON }, (_, index) => addDays(today, index))
  const selected = new Set(known ? picked : [])

  function toggle(day: string) {
    const base = known ? picked : []
    let next = base.includes(day) ? base.filter((item) => item !== day) : [...base, day]
    if (!known && day !== today && !next.includes(today)) next = [...next, today]
    next.sort()
    setPicked(next)
    setKnown(true)
    startTransition(async () => {
      await saveDriverDays(next)
    })
  }

  return (
    <details className="rounded-2xl bg-card px-3 py-2 ring-1 ring-foreground/10">
      <summary className="cursor-pointer text-base font-semibold">{title}</summary>
      <p className="mt-2 text-sm text-muted-foreground">{known ? hint : pendingHint}</p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        {days.map((day) => {
          const on = selected.has(day)
          return (
            <button
              key={day}
              type="button"
              aria-pressed={on}
              disabled={pending}
              onClick={() => toggle(day)}
              className={cn(
                "h-12 rounded-xl text-sm font-semibold",
                on ? "bg-green-200 text-green-950" : "bg-background ring-1 ring-foreground/15",
                day === today && "ring-2 ring-green-700",
              )}
            >
              {dayLabel(day, locale)}
            </button>
          )
        })}
      </div>
    </details>
  )
}

function dayLabel(day: string, locale: string) {
  const [year, month, date] = day.split("-").map(Number)
  if (!year || !month || !date) return day
  const value = new Date(Date.UTC(year, month - 1, date))
  const weekday = new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" }).format(value)
  return `${date} ${weekday}`
}
