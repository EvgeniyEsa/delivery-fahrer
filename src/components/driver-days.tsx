"use client"

import { useEffect, useState, useTransition } from "react"

import { saveDriverDays } from "@/app/driver/actions"
import { useDriverPhrase } from "@/components/driver-prefs"
import { buttonVariants } from "@/components/ui/button"
import { cn } from "cn"
import {
  driverCalendarBounds,
  driverCalendarMark,
  driverMonthCells,
  sameDayList,
  shiftDriverMonth,
} from "@/lib/driver-calendar"

export function DriverDays({
  today,
  dates,
  chosen,
  committed,
  bonusesOpen,
  locale,
  title,
  hint,
  pendingHint,
  draftHint,
  missedHint,
}: {
  today: string
  dates: string[]
  chosen: boolean
  committed: boolean
  bonusesOpen: boolean
  locale: string
  title: string
  hint: string
  pendingHint: string
  draftHint: string
  missedHint: string
}) {
  const { t } = useDriverPhrase()
  useEffect(() => {
    document.body.setAttribute("data-driver-tour-open", "ready")
  }, [])
  const [picked, setPicked] = useState(dates)
  const [saved, setSaved] = useState(dates)
  const [locked, setLocked] = useState(committed)
  const [month, setMonth] = useState(today.slice(0, 7))
  const [open, setOpen] = useState(false)
  const [pending, startTransition] = useTransition()
  const bounds = driverCalendarBounds(today)
  const marks = new Set(picked)
  const upcomingPicked = picked.filter((day) => day >= today && day <= bounds.max)
  const upcomingSaved = saved.filter((day) => day >= today && day <= bounds.max)
  const dirty = !locked || !sameDayList(upcomingPicked, upcomingSaved)
  const canConfirm = !pending && dirty && (upcomingPicked.length > 0 || locked)
  const copy = locale.toLowerCase().startsWith("ru")
    ? {
        previous: "Предыдущий месяц",
        next: "Следующий месяц",
        worked: "уже работал",
        open: "Показать календарь",
        close: "Свернуть календарь",
      }
    : {
        previous: "Vorheriger Monat",
        next: "Nächster Monat",
        worked: "gearbeitet",
        open: "Kalender zeigen",
        close: "Kalender einklappen",
      }
  const weekdays = weekdayLabels(locale)

  function toggle(day: string) {
    if (day < today || day > bounds.max || pending) return
    const next = (picked.includes(day) ? picked.filter((item) => item !== day) : [...picked, day]).sort()
    setPicked(next)
  }

  function confirmDays() {
    if (!canConfirm) return
    startTransition(async () => {
      const result = await saveDriverDays(picked)
      if (!result.ok) return
      setSaved(picked)
      setLocked(true)
    })
  }

  function calendarHint() {
    if (!bonusesOpen) return missedHint
    if (!chosen && upcomingPicked.length === 0 && !locked) return pendingHint
    if (dirty) return draftHint
    return hint
  }

  return (
    <section data-driver-chrome="" className="rounded-xl bg-card p-3 ring-1 ring-foreground/10" data-driver-days="">
      <button
        type="button"
        data-driver-days-toggle=""
        aria-expanded={open}
        aria-label={open ? copy.close : copy.open}
        className="flex w-full items-center justify-between gap-3 text-left"
        onClick={() => setOpen((current) => !current)}
      >
        <h2 className="text-lg font-semibold">{title}</h2>
        <span className="text-xl text-muted-foreground" aria-hidden>
          {open ? "▴" : "▾"}
        </span>
      </button>
      <p className="mt-1 text-sm text-muted-foreground">{calendarHint()}</p>
      {open ? (
      <div data-driver-days-panel="">
      <div className="mt-3 flex items-center justify-between gap-3">
        <button
          type="button"
          className="size-11 rounded-xl border text-xl disabled:opacity-40"
          aria-label={copy.previous}
          disabled={month <= bounds.minMonth || pending}
          onClick={() => setMonth((current) => shiftDriverMonth(current, -1))}
        >
          ‹
        </button>
        <p className="text-base font-semibold">{monthTitle(month, locale)}</p>
        <button
          type="button"
          className="size-11 rounded-xl border text-xl disabled:opacity-40"
          aria-label={copy.next}
          disabled={month >= bounds.maxMonth || pending}
          onClick={() => setMonth((current) => shiftDriverMonth(current, 1))}
        >
          ›
        </button>
      </div>
      <div className="mt-3 grid grid-cols-7 gap-1 text-center text-xs text-muted-foreground">
        {weekdays.map((day, index) => (
          <div key={`${day}-${index}`} className="py-1">
            {day}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {driverMonthCells(month).map((day, index) => {
          if (!day) return <div key={`empty-${index}`} />
          const number = Number(day.slice(8))
          const inRange = day >= bounds.min && day <= bounds.max
          if (!inRange) {
            return (
              <div key={day} className="flex h-11 items-center justify-center rounded-xl text-muted-foreground/50">
                {number}
              </div>
            )
          }
          const mark = driverCalendarMark(day, today, [...marks])
          if (day < today) {
            return (
              <div
                key={day}
                aria-label={mark === "worked" ? `${formatDay(day, locale)}, ${copy.worked}` : formatDay(day, locale)}
                className={cn(
                  "flex h-11 flex-col items-center justify-center rounded-xl text-sm",
                  mark === "worked" ? "bg-green-200 text-green-950" : "text-muted-foreground/50",
                )}
              >
                <span>{number}</span>
                <span className={cn("mt-0.5 size-1.5 rounded-full", mark === "worked" ? "bg-green-800" : "")} />
              </div>
            )
          }
          const selected = mark === "selected"
          return (
            <button
              key={day}
              type="button"
              aria-pressed={selected}
              aria-label={formatDay(day, locale)}
              disabled={pending}
              onClick={() => toggle(day)}
              className={cn(
                "flex h-11 flex-col items-center justify-center rounded-xl text-sm",
                selected ? "bg-primary text-primary-foreground" : "hover:bg-muted",
                day === today && !selected && "ring-2 ring-foreground/30",
              )}
            >
              <span>{number}</span>
              <span className="mt-0.5 size-1.5" />
            </button>
          )
        })}
      </div>
      <button
        type="button"
        disabled={!canConfirm}
        onClick={confirmDays}
        className={cn(buttonVariants({ size: "lg" }), "mt-3 h-12 w-full text-base")}
      >
        {t("confirm")}
      </button>
      </div>
      ) : null}
    </section>
  )
}

function weekdayLabels(locale: string) {
  return Array.from({ length: 7 }, (_, index) =>
    new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" }).format(
      new Date(Date.UTC(2024, 0, 1 + index)),
    ),
  )
}

function monthTitle(month: string, locale: string) {
  const [year, monthNumber] = month.split("-").map(Number)
  if (!year || !monthNumber) return month
  return new Intl.DateTimeFormat(locale, {
    month: "long",
    year: "numeric",
    timeZone: "Europe/Berlin",
  }).format(new Date(Date.UTC(year, monthNumber - 1, 1, 12)))
}

function formatDay(isoDate: string, locale: string) {
  const [year, month, day] = isoDate.split("-").map(Number)
  if (!year || !month || !day) return isoDate
  return new Intl.DateTimeFormat(locale, {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "Europe/Berlin",
  }).format(new Date(Date.UTC(year, month - 1, day, 12)))
}
