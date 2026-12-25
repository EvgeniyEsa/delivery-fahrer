"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useEffect, useState } from "react"

import { useAboRepeat } from "@/components/abo-repeat"
import { customerCalendarCell } from "@/lib/customer-order-layout"

const WEEKDAYS = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"]

export function OrderCalendar({
  token,
  selected,
  min,
  max,
  ordered,
  closed,
  paused = [],
  viewMax = max,
  viewMin = min,
  basePath = "/order",
  link = "",
  hint,
}: {
  token: string
  selected: string
  min: string
  max: string
  ordered: string[]
  closed: string[]
  paused?: string[]
  viewMax?: string
  viewMin?: string
  basePath?: string
  link?: string
  hint?: string
}) {
  const [month, setMonth] = useState(selected.slice(0, 7))
  const router = useRouter()
  const repeat = useAboRepeat()
  const picking = Boolean(repeat?.picking)
  const repeatDays = new Set(repeat?.repeats ?? [])
  const orderedDays = new Set(ordered)
  const closedDays = new Set(closed)
  const pausedDays = new Set(paused)
  const cells = monthCells(month)
  const minMonth = viewMin.slice(0, 7)
  const maxMonth = viewMax.slice(0, 7)
  const guide = picking ? guideDays(cells, selected, min, max, pausedDays, closedDays) : []
  const guideStep = useGuideStep(picking && guide.length > 0)
  const tapping = guideStep === 1 ? guide[0] : guideStep === 3 ? guide[1] ?? guide[0] : ""
  const ghost = new Set<string>()
  if (guide[0] && guideStep >= 2 && guideStep <= 5) ghost.add(guide[0])
  if (guide[1] && guideStep >= 4 && guideStep <= 5) ghost.add(guide[1])

  return (
    <section id="abo-calendar" data-tour="day" className="rounded-xl bg-card p-3 ring-1 ring-foreground/10">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          className="size-11 rounded-xl border text-xl disabled:opacity-40"
          aria-label="Vorheriger Monat"
          disabled={month <= minMonth}
          onClick={() => setMonth((current) => shiftMonth(current, -1))}
        >
          ‹
        </button>
        <h2 className="text-lg font-semibold">{monthTitle(month)}</h2>
        <button
          type="button"
          className="size-11 rounded-xl border text-xl disabled:opacity-40"
          aria-label="Nächster Monat"
          disabled={month >= maxMonth}
          onClick={() => setMonth((current) => shiftMonth(current, 1))}
        >
          ›
        </button>
      </div>
      {picking ? (
        <p className="mt-3 text-center text-sm font-medium">
          {guideStep >= 5 ? "Unten auf Speichern tippen." : "Tippen Sie weitere Tage direkt hier an."}
        </p>
      ) : null}
      <div className="mt-3 grid min-w-0 grid-cols-7 gap-1 text-center text-xs text-muted-foreground">
        {WEEKDAYS.map((day) => (
          <div key={day} className="py-1">
            {day}
          </div>
        ))}
      </div>
      <div className="grid min-w-0 grid-cols-7 gap-1">
        {cells.map((day, index) => {
          if (!day) return <div key={`empty-${index}`} />
          const number = Number(day.slice(8))
          const inRange = day >= min && day <= max
          const isPast = day < min && day >= viewMin
          const isClosed = closedDays.has(day)
          if (isClosed && !isPast) {
            return (
              <div
                key={day}
                className={`${customerCalendarCell} font-medium text-red-700 line-through`}
                aria-label={`${formatDay(day)}, geschlossen`}
              >
                {number}
              </div>
            )
          }
          if (!inRange && !isPast) {
            return (
              <div key={day} className={`${customerCalendarCell} text-muted-foreground/50`}>
                {number}
              </div>
            )
          }
          const isSelected = day === selected
          const isPaused = pausedDays.has(day)
          const isRepeat = repeatDays.has(day)
          const isGhost = ghost.has(day) && !isSelected && !isRepeat
          const className = `${customerCalendarCell} flex-col ${
            isSelected || isRepeat
              ? "bg-primary text-primary-foreground"
              : isGhost
                ? "bg-sky-100 text-sky-950 ring-2 ring-sky-700"
                : isPaused
                  ? "bg-amber-100 text-amber-950 hover:bg-amber-200"
                  : "hover:bg-muted"
          } ${tapping === day ? "scale-95" : ""}`
          const finger = tapping === day ? <span className="guide-finger" /> : null
          if (picking && inRange && !isPaused) {
            return (
              <button
                key={day}
                type="button"
                aria-label={formatDay(day)}
                aria-pressed={isSelected || isRepeat}
                className={className}
                onClick={() => {
                  if (!isSelected) repeat?.toggle(day)
                }}
              >
                {finger}
                <span>{number}</span>
                {orderedDays.has(day) ? (
                  <span className={`mt-0.5 size-1.5 rounded-full ${isSelected || isRepeat ? "bg-primary-foreground" : "bg-primary"}`} />
                ) : (
                  <span className="mt-0.5 size-1.5" />
                )}
              </button>
            )
          }
          if (picking) {
            return (
              <div key={day} className={className}>
                {finger}
                <span>{number}</span>
                <span className="mt-0.5 size-1.5" />
              </div>
            )
          }
          return (
            <Link
              key={day}
              href={link ? link.replaceAll("{day}", day) : `${basePath}/${token}?date=${day}`}
              aria-label={formatDay(day)}
              aria-current={isSelected ? "date" : undefined}
              className={className}
              onClick={(event) => {
                if (link || basePath !== "/abo") return
                const bakery = new URLSearchParams(window.location.search).get("bakery")
                if (!bakery) return
                event.preventDefault()
                router.push(`${basePath}/${token}?date=${day}&bakery=${encodeURIComponent(bakery)}`)
              }}
            >
              <span>{number}</span>
              {orderedDays.has(day) ? (
                <span
                  className={`mt-0.5 size-1.5 rounded-full ${isSelected ? "bg-primary-foreground" : "bg-primary"}`}
                />
              ) : (
                <span className="mt-0.5 size-1.5" />
              )}
            </Link>
          )
        })}
      </div>
      <p className="mt-3 text-sm text-muted-foreground">
        {hint ??
          "Punkt = bereits bestellt. Orange Tage: das Abo ist pausiert. Durchgestrichene Tage: die Bäckerei hat geschlossen, eine Bestellung ist nicht möglich. Heute und vergangene Tage öffnen nur den Lieferschein."}
        {picking ? " Schwarz markierte Tage erhalten dieselbe Bestellung." : ""}
      </p>
      {picking ? (
        <style>{`
          .guide-finger {
            position: absolute;
            left: 50%;
            top: 50%;
            z-index: 2;
            width: 1.35rem;
            height: 1.35rem;
            margin: -0.675rem 0 0 -0.675rem;
            border-radius: 9999px;
            background: rgba(24, 24, 27, 0.28);
            pointer-events: none;
            animation: guide-finger 0.45s ease-out;
          }
          @keyframes guide-finger {
            0% { transform: translateY(-14px) scale(1.2); opacity: 0; }
            45% { opacity: 1; }
            100% { transform: translateY(0) scale(0.8); opacity: 1; }
          }
          @media (prefers-reduced-motion: reduce) {
            .guide-finger { display: none; }
          }
        `}</style>
      ) : null}
    </section>
  )
}

function useGuideStep(active: boolean) {
  const [step, setStep] = useState(0)
  useEffect(() => {
    if (!active) return
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
    const delays = [500, 420, 700, 420, 900, 1100]
    let current = 0
    let timer = 0
    const tick = () => {
      current = (current + 1) % 6
      setStep(current)
      timer = window.setTimeout(tick, delays[current])
    }
    timer = window.setTimeout(tick, delays[0])
    return () => {
      window.clearTimeout(timer)
      setStep(0)
    }
  }, [active])
  return active ? step : 0
}

function guideDays(
  cells: Array<string | null>,
  selected: string,
  min: string,
  max: string,
  paused: Set<string>,
  closed: Set<string>,
) {
  const weekday = new Date(`${selected}T12:00:00Z`).getUTCDay()
  const open = cells.filter((day): day is string => {
    if (!day || day === selected || day < min || day > max) return false
    if (paused.has(day) || closed.has(day)) return false
    return true
  })
  const sameWeekday = open.filter((day) => new Date(`${day}T12:00:00Z`).getUTCDay() === weekday)
  return (sameWeekday.length > 0 ? sameWeekday : open).slice(0, 2)
}

function formatDay(isoDate: string) {
  const [year, month, day] = isoDate.split("-").map(Number)
  if (!year || !month || !day) return isoDate
  return new Intl.DateTimeFormat("de-DE", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "Europe/Berlin",
  }).format(new Date(Date.UTC(year, month - 1, day, 12)))
}

function monthCells(month: string) {
  const [year, monthNumber] = month.split("-").map(Number)
  if (!year || !monthNumber) return []
  const first = new Date(Date.UTC(year, monthNumber - 1, 1))
  const offset = (first.getUTCDay() + 6) % 7
  const count = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate()
  const cells: Array<string | null> = Array.from({ length: offset }, () => null)
  for (let day = 1; day <= count; day++) {
    cells.push(`${month}-${String(day).padStart(2, "0")}`)
  }
  return cells
}

function shiftMonth(month: string, delta: number) {
  const [year, monthNumber] = month.split("-").map(Number)
  if (!year || !monthNumber) return month
  const date = new Date(Date.UTC(year, monthNumber - 1 + delta, 1))
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`
}

function monthTitle(month: string) {
  const [year, monthNumber] = month.split("-").map(Number)
  if (!year || !monthNumber) return month
  return new Intl.DateTimeFormat("de-DE", {
    month: "long",
    year: "numeric",
    timeZone: "Europe/Berlin",
  }).format(new Date(Date.UTC(year, monthNumber - 1, 1, 12)))
}
