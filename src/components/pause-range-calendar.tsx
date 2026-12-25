"use client"

import { useEffect, useRef, useState, useTransition } from "react"
import { useRouter } from "next/navigation"

import { removeOfficePause, saveOfficePause } from "@/app/(dashboard)/subscriptions/actions"
import { removePortalPause, savePortalPause } from "@/app/order/[token]/actions"
import { customerCalendarCell } from "@/lib/customer-order-layout"
import { pauseGuideDays, pauseGuideRange } from "@/lib/pause-guide"
import {
  PORTAL_TOUR_PAUSE_CLOSE,
  PORTAL_TOUR_PAUSE_FROM,
  PORTAL_TOUR_PAUSE_OPEN,
  PORTAL_TOUR_PAUSE_TO,
} from "@/lib/portal-tour"
import { pauseSavedLabel, type SubscriptionPause } from "@/lib/subscription-pause"

const COPY = {
  de: {
    title: "Abo pausieren",
    hint: "Tippen Sie den ersten Tag und danach den letzten. In diesem Zeitraum kommt keine Lieferung.",
    save: "Pause speichern",
    saving: "Wird gespeichert…",
    remove: "Aufheben",
    empty: "Keine Pause gesetzt.",
    saved: "Pause gespeichert.",
    removed: "Pause aufgehoben.",
    from: "Von",
    to: "Bis",
    weekdays: ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"],
    locale: "de-DE",
    previous: "Vorheriger Monat",
    next: "Nächster Monat",
  },
  ru: {
    title: "Пауза абонемента",
    hint: "Нажмите первый день, потом последний. В эти дни доставки не будет.",
    save: "Поставить на паузу",
    saving: "Сохраняем…",
    remove: "Снять паузу",
    empty: "Паузы нет.",
    saved: "Пауза сохранена.",
    removed: "Пауза снята.",
    from: "От",
    to: "До",
    weekdays: ["пн", "вт", "ср", "чт", "пт", "сб", "вс"],
    locale: "ru-RU",
    previous: "Предыдущий месяц",
    next: "Следующий месяц",
  },
} as const

export function PauseRangeCalendar({
  pauses,
  min,
  max,
  locale,
  token,
  subscriberId,
}: {
  pauses: SubscriptionPause[]
  min: string
  max: string
  locale: "de" | "ru"
  token?: string
  subscriberId?: string
}) {
  const copy = COPY[locale]
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [month, setMonth] = useState(min.slice(0, 7))
  const [from, setFrom] = useState<string | null>(null)
  const [to, setTo] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const [tourDemo, setTourDemo] = useState<"off" | "open" | "from" | "to">("off")
  const openedByTour = useRef(false)
  const minMonth = min.slice(0, 7)
  const maxMonth = max.slice(0, 7)
  const start = from && to ? (from <= to ? from : to) : from
  const end = from && to ? (from <= to ? to : from) : from

  function pick(day: string) {
    setNotice(null)
    setError(null)
    if (!from || (from && to)) {
      setFrom(day)
      setTo(null)
      return
    }
    setTo(day)
  }

  function save() {
    if (!start || !end) return
    const savePause = token
      ? savePortalPause(token, start, end)
      : subscriberId
        ? saveOfficePause(subscriberId, start, end)
        : Promise.resolve({ ok: false as const, error: "Pause ist nicht verfügbar." })
    startTransition(async () => {
      const result = await savePause
      if (!result.ok) {
        setError(result.error)
        setNotice(null)
        return
      }
      setFrom(null)
      setTo(null)
      setError(null)
      setNotice(copy.saved)
      router.refresh()
    })
  }

  function remove(pause: SubscriptionPause) {
    const removePause = token
      ? removePortalPause(token, pause.from, pause.to)
      : subscriberId
        ? removeOfficePause(subscriberId, pause.from, pause.to)
        : Promise.resolve({ ok: false as const, error: "Pause ist nicht verfügbar." })
    startTransition(async () => {
      const result = await removePause
      if (!result.ok) {
        setError(result.error)
        setNotice(null)
        return
      }
      setError(null)
      setNotice(copy.removed)
      router.refresh()
    })
  }

  const pauseLabel = pauses
    .map((pause) => {
      const dates = `${formatDay(pause.from, copy.locale)} – ${formatDay(pause.to, copy.locale)}`
      const saved = pauseSavedLabel(pause, locale)
      return saved ? `${dates} · ${saved}` : dates
    })
    .join(", ")
  const cells = monthCells(month)
  const [guideFirst = "", guideLast = ""] = pauseGuideDays(cells, min, max)
  const guideStep = usePauseGuide(open && !from && tourDemo === "off" && Boolean(guideFirst && guideLast))
  const demoStart = tourDemo === "from" || tourDemo === "to" ? guideFirst : ""
  const demoEnd = tourDemo === "to" ? guideLast : ""
  const shownOpen = open || tourDemo !== "off"

  useEffect(() => {
    const openPause = () => {
      setTourDemo("open")
      setOpen((current) => {
        if (!current) openedByTour.current = true
        return true
      })
    }
    const showFrom = () => {
      openPause()
      setTourDemo("from")
    }
    const showTo = () => {
      openPause()
      setTourDemo("to")
    }
    const closePause = () => {
      setTourDemo("off")
      if (openedByTour.current) {
        setOpen(false)
        openedByTour.current = false
      }
    }
    window.addEventListener(PORTAL_TOUR_PAUSE_OPEN, openPause)
    window.addEventListener(PORTAL_TOUR_PAUSE_FROM, showFrom)
    window.addEventListener(PORTAL_TOUR_PAUSE_TO, showTo)
    window.addEventListener(PORTAL_TOUR_PAUSE_CLOSE, closePause)
    return () => {
      window.removeEventListener(PORTAL_TOUR_PAUSE_OPEN, openPause)
      window.removeEventListener(PORTAL_TOUR_PAUSE_FROM, showFrom)
      window.removeEventListener(PORTAL_TOUR_PAUSE_TO, showTo)
      window.removeEventListener(PORTAL_TOUR_PAUSE_CLOSE, closePause)
    }
  }, [])
  const tapping = guideStep === 1 ? guideFirst : guideStep === 3 ? guideLast : ""
  const ghost = new Set<string>()
  if (guideFirst && guideStep >= 2 && guideStep <= 5) ghost.add(guideFirst)
  if (guideFirst && guideLast && guideStep >= 4 && guideStep <= 5) {
    for (const day of pauseGuideRange(guideFirst, guideLast)) ghost.add(day)
  }

  return (
    <section data-tour="pause" className="rounded-xl bg-card p-3 ring-1 ring-foreground/10">
      <button
        type="button"
        className="flex w-full items-center justify-between gap-3 text-left"
        aria-expanded={shownOpen}
        onClick={() => setOpen((current) => !current)}
      >
        <span>
          <span className="block text-lg font-semibold">{copy.title}</span>
          {!shownOpen && pauseLabel ? (
            <span className="mt-1 block text-sm font-normal text-muted-foreground">{pauseLabel}</span>
          ) : null}
        </span>
        <span aria-hidden className="text-xl text-muted-foreground">
          {shownOpen ? "▾" : "▸"}
        </span>
      </button>
      {shownOpen ? (
        <>
      <p className="mt-1 text-sm text-muted-foreground">{copy.hint}</p>
      {guideStep > 0 ? (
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
      <div className="mt-3 flex items-center justify-between gap-3">
        <button
          type="button"
          className="size-11 rounded-xl border text-xl disabled:opacity-40"
          aria-label={copy.previous}
          disabled={month <= minMonth || pending}
          onClick={() => setMonth((current) => shiftMonth(current, -1))}
        >
          ‹
        </button>
        <p className="text-base font-semibold">{monthTitle(month, copy.locale)}</p>
        <button
          type="button"
          className="size-11 rounded-xl border text-xl disabled:opacity-40"
          aria-label={copy.next}
          disabled={month >= maxMonth || pending}
          onClick={() => setMonth((current) => shiftMonth(current, 1))}
        >
          ›
        </button>
      </div>
      <div className="mt-3 grid min-w-0 grid-cols-7 gap-1 text-center text-xs text-muted-foreground">
        {copy.weekdays.map((day) => (
          <div key={day} className="py-1">
            {day}
          </div>
        ))}
      </div>
      <div data-tour="pause-open" className="grid min-w-0 grid-cols-7 gap-1">
        {cells.map((day, index) => {
          if (!day) return <div key={`empty-${index}`} />
          const inRange = day >= min && day <= max
          const chosen = Boolean(start && end && day >= start && day <= end)
          const demoChosen = Boolean(demoStart && (demoEnd ? day >= demoStart && day <= demoEnd : day === demoStart))
          const paused = pauses.some((pause) => day >= pause.from && day <= pause.to)
          const shown = ghost.has(day) && !chosen
          if (!inRange) {
            return (
              <div key={day} className={`${customerCalendarCell} text-muted-foreground/50`}>
                {Number(day.slice(8))}
              </div>
            )
          }
          return (
            <button
              key={day}
              type="button"
              disabled={pending}
              aria-pressed={chosen || demoChosen}
              aria-label={formatDay(day, copy.locale)}
              data-tour={day === guideFirst ? "pause-from" : day === guideLast ? "pause-to" : undefined}
              onClick={() => {
                if (tourDemo !== "off") return
                pick(day)
              }}
              className={`${customerCalendarCell} ${
                chosen || demoChosen
                  ? "bg-amber-500 text-amber-950"
                  : paused
                    ? "bg-amber-100 text-amber-950"
                    : shown
                      ? "bg-sky-100 text-sky-950 ring-2 ring-sky-700"
                      : "hover:bg-muted"
              } ${tapping === day ? "scale-95" : ""}`}
            >
              {tapping === day ? <span className="guide-finger" /> : null}
              {Number(day.slice(8))}
            </button>
          )
        })}
      </div>
      <p className="mt-3 text-sm">
        {copy.from}: {start ? formatDay(start, copy.locale) : "—"}. {copy.to}: {end ? formatDay(end, copy.locale) : "—"}
      </p>
      <button
        type="button"
        className="mt-3 h-12 w-full rounded-xl bg-primary text-base font-medium text-primary-foreground disabled:opacity-40"
        disabled={!start || !end || pending || tourDemo !== "off"}
        onClick={save}
      >
        {pending ? copy.saving : copy.save}
      </button>
      <ul className="mt-4 flex flex-col gap-2">
        {pauses.length === 0 ? <li className="text-sm text-muted-foreground">{copy.empty}</li> : null}
        {pauses.map((pause) => {
          const saved = pauseSavedLabel(pause, locale)
          return (
          <li key={`${pause.from}-${pause.to}-${pause.savedBy ?? ""}-${pause.savedName ?? ""}`} className="flex items-center justify-between gap-3 text-sm">
            <span>
              <span className="block">
                {formatDay(pause.from, copy.locale)} – {formatDay(pause.to, copy.locale)}
              </span>
              {saved ? <span className="mt-0.5 block text-muted-foreground">{saved}</span> : null}
            </span>
            <button
              type="button"
              className="rounded-lg border px-3 py-2 disabled:opacity-40"
              disabled={pending}
              onClick={() => remove(pause)}
            >
              {copy.remove}
            </button>
          </li>
          )
        })}
      </ul>
      {notice ? <p className="mt-3 rounded-xl bg-green-100 px-4 py-3 text-green-950">{notice}</p> : null}
      {error ? <p className="mt-3 rounded-xl bg-destructive/10 px-4 py-3 text-destructive">{error}</p> : null}
        </>
      ) : null}
    </section>
  )
}

function usePauseGuide(active: boolean) {
  const [step, setStep] = useState(0)
  useEffect(() => {
    if (!active) {
      setStep(0)
      return
    }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
    const delays = [500, 420, 700, 420, 900, 1100]
    let current = 0
    let timer = window.setTimeout(function tick() {
      current += 1
      if (current > 5) {
        setStep(0)
        return
      }
      setStep(current)
      timer = window.setTimeout(tick, delays[current])
    }, delays[0])
    return () => window.clearTimeout(timer)
  }, [active])
  return step
}

function formatDay(isoDate: string, locale: string) {
  const [year, month, day] = isoDate.split("-").map(Number)
  if (!year || !month || !day) return isoDate
  return new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "long",
    year: "numeric",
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
  for (let day = 1; day <= count; day += 1) {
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

function monthTitle(month: string, locale: string) {
  const [year, monthNumber] = month.split("-").map(Number)
  if (!year || !monthNumber) return month
  return new Intl.DateTimeFormat(locale, {
    month: "long",
    year: "numeric",
    timeZone: "Europe/Berlin",
  }).format(new Date(Date.UTC(year, monthNumber - 1, 1, 12)))
}
