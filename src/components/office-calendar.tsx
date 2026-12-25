"use client"

import { useState, useTransition } from "react"

import { addOfficeReminder, toggleOfficeReminder, updateOfficeReminderDate } from "@/app/(dashboard)/calendar/actions"
import { buttonVariants } from "@/components/ui/button"
import {
  REMINDER_KINDS,
  listReminders,
  monthCells,
  reminderDue,
  shiftMonths,
  type CalendarBook,
  type ReminderKind,
} from "@/lib/office-calendar"
import { cn } from "cn"

const WEEKDAYS = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"]
const MONTHS = [
  "январь",
  "февраль",
  "март",
  "апрель",
  "май",
  "июнь",
  "июль",
  "август",
  "сентябрь",
  "октябрь",
  "ноябрь",
  "декабрь",
]

export function OfficeCalendar({ book, today, month }: { book: CalendarBook; today: string; month: string }) {
  const [kind, setKind] = useState<ReminderKind>("gift")
  const [title, setTitle] = useState("")
  const [eventDate, setEventDate] = useState("")
  const [shownMonth, setShownMonth] = useState(month)
  const [note, setNote] = useState("")
  const [url, setUrl] = useState("")
  const [error, setError] = useState("")
  const [pending, startTransition] = useTransition()
  const reminders = listReminders(book)
  const cells = monthCells(shownMonth, reminders)
  const monthIndex = Number(shownMonth.slice(5, 7)) - 1
  const monthTitle = `${MONTHS[monthIndex] ?? shownMonth} ${shownMonth.slice(0, 4)}`

  function chooseDay(on: string) {
    setEventDate(on)
    setShownMonth(on.slice(0, 7))
  }

  function moveMonth(step: number) {
    const next = shiftMonths(`${shownMonth}-01`, step)
    if (next) setShownMonth(next.slice(0, 7))
  }

  function add(event: React.FormEvent) {
    event.preventDefault()
    startTransition(async () => {
      const result = await addOfficeReminder({ title, kind, eventDate, note, url })
      if (!result.ok) {
        setError("Напоминание не сохранилось.")
        return
      }
      setTitle("")
      setEventDate("")
      setNote("")
      setUrl("")
      setError("")
    })
  }

  return (
    <div className="flex flex-col gap-6">
      <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <div className="mb-3 flex items-center justify-between gap-3">
          <button
            type="button"
            className="size-10 rounded-lg border text-xl"
            aria-label="Предыдущий месяц"
            onClick={() => moveMonth(-1)}
          >
            ‹
          </button>
          <h2 className="text-base font-semibold capitalize">{monthTitle}</h2>
          <button
            type="button"
            className="size-10 rounded-lg border text-xl"
            aria-label="Следующий месяц"
            onClick={() => moveMonth(1)}
          >
            ›
          </button>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center text-xs text-muted-foreground">
          {WEEKDAYS.map((day) => (
            <div key={day}>{day}</div>
          ))}
        </div>
        <div className="mt-2 grid grid-cols-7 gap-1">
          {cells.map((cell) => (
            <button
              key={cell.on}
              type="button"
              aria-pressed={cell.on === eventDate}
              aria-label={cell.on.split("-").reverse().join(".")}
              className={cn(
                "min-h-16 rounded-md px-1 py-1 text-left text-xs",
                cell.inMonth ? "bg-background" : "text-muted-foreground",
                cell.on === today && "ring-1 ring-foreground",
                cell.on === eventDate && "bg-foreground text-background",
              )}
              onClick={() => chooseDay(cell.on)}
            >
              <div>{Number(cell.on.slice(8))}</div>
              {cell.marks.slice(0, 2).map((mark) => (
                <p key={mark} className="truncate text-[10px] leading-tight">
                  {mark}
                </p>
              ))}
            </button>
          ))}
        </div>
      </section>

      <form className="grid gap-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10" onSubmit={add}>
        <div className="flex flex-wrap gap-2">
          {REMINDER_KINDS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={cn(buttonVariants({ variant: kind === item.id ? "default" : "outline" }), "h-9")}
              onClick={() => setKind(item.id)}
            >
              {item.title}
            </button>
          ))}
        </div>
        <input
          className="h-10 rounded-lg border bg-background px-3"
          placeholder="Что напомнить"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          required
        />
        <label className="flex flex-col gap-1 text-sm">
          Дата события
          <input
            type="date"
            className="h-10 rounded-lg border bg-background px-3"
            value={eventDate}
            onChange={(event) => {
              const next = event.target.value
              setEventDate(next)
              if (/^\d{4}-\d{2}-\d{2}$/.test(next)) setShownMonth(next.slice(0, 7))
            }}
            required
          />
        </label>
        <input
          className="h-10 rounded-lg border bg-background px-3"
          placeholder="Ссылка"
          value={url}
          onChange={(event) => setUrl(event.target.value)}
        />
        <textarea
          className="min-h-20 rounded-lg border bg-background px-3 py-2"
          placeholder="Заметка"
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
        <p className="text-sm text-muted-foreground">
          Подарок напоминает за месяц, за две недели и за два дня. Не день в день.
        </p>
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        <button type="submit" className={cn(buttonVariants(), "h-10 w-fit")} disabled={pending}>
          Записать
        </button>
      </form>

      <table className="summary-zebra w-full text-left text-sm">
        <thead>
          <tr>
            <th className="px-3 py-2">Дата</th>
            <th className="px-3 py-2">Пометка</th>
            <th className="px-3 py-2">Напоминание</th>
            <th className="px-3 py-2"></th>
          </tr>
        </thead>
        <tbody>
          {reminders.map((item) => (
            <tr key={item.id}>
              <td className="px-3 py-2 whitespace-nowrap">
                <input
                  type="date"
                  aria-label="Дата события"
                  className="h-8 rounded-md border bg-background px-2"
                  value={item.eventDate}
                  disabled={pending}
                  onChange={(event) => {
                    const nextDate = event.target.value
                    if (!nextDate) return
                    startTransition(async () => {
                      const result = await updateOfficeReminderDate(item.eventId, nextDate)
                      if (!result.ok) setError("Дата не сохранилась.")
                      else setError("")
                    })
                  }}
                />
                {item.on !== item.eventDate ? (
                  <p className="mt-1 text-xs text-muted-foreground">{item.on.split("-").reverse().join(".")}</p>
                ) : null}
              </td>
              <td className="px-3 py-2">{item.mark}</td>
              <td className="px-3 py-2">
                <p className={item.done ? "line-through" : undefined}>{item.title}</p>
                <p className="text-xs text-muted-foreground">Событие {item.eventDate.split("-").reverse().join(".")}</p>
                {item.url ? (
                  <a className="text-xs underline" href={item.url} target="_blank" rel="noreferrer">
                    Ссылка
                  </a>
                ) : null}
                {reminderDue(item.on, today, item.done) ? (
                  <p className="text-xs font-medium">Пора</p>
                ) : null}
              </td>
              <td className="px-3 py-2">
                <button
                  type="button"
                  className={cn(buttonVariants({ variant: "outline" }), "h-8")}
                  onClick={() =>
                    startTransition(async () => {
                      await toggleOfficeReminder(item.id, !item.done)
                    })
                  }
                >
                  {item.done ? "Вернуть" : "Сделано"}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
