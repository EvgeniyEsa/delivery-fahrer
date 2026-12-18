"use client"

import { useEffect, useState, useTransition } from "react"

import { loadMonthOrders, saveMonthOrders } from "@/app/(dashboard)/invoices/actions"
import { ProductNameField } from "@/components/product-name-field"
import { Button } from "@/components/ui/button"
import type { MonthOrderColumn, MonthOrderDay, MonthOrderSubscriber } from "@/lib/month-orders"

type Column = MonthOrderColumn

export function MonthOrderTable({
  clientKey,
  from,
  to,
  enabled,
  onSaved,
}: {
  clientKey: string
  from: string
  to: string
  enabled: boolean
  onSaved: () => void
}) {
  const [columns, setColumns] = useState<Column[]>([])
  const [days, setDays] = useState<MonthOrderDay[]>([])
  const [subscribers, setSubscribers] = useState<MonthOrderSubscriber[]>([])
  const [addedDay, setAddedDay] = useState("")
  const [addedSubscriber, setAddedSubscriber] = useState("")
  const [baseline, setBaseline] = useState<Record<string, Record<string, number>>>({})
  const [suggestions, setSuggestions] = useState<string[]>([])
  const [newName, setNewName] = useState("")
  const [addKey, setAddKey] = useState(0)
  const [message, setMessage] = useState("")
  const [problem, setProblem] = useState("")
  const [loading, setLoading] = useState(false)
  const [pending, startTransition] = useTransition()

  useEffect(() => {
    if (!enabled || !clientKey || !from || !to) return
    let cancel = false
    setLoading(true)
    setMessage("")
    setProblem("")
    void loadMonthOrders({ clientKey, from, to }).then((result) => {
      if (cancel) return
      setLoading(false)
      if (!result.ok) {
        setColumns([])
        setDays([])
        setSubscribers([])
        setBaseline({})
        setSuggestions([])
        setProblem(result.error)
        return
      }
      setColumns(result.table.columns)
      setDays(result.table.days)
      setSubscribers(result.table.subscribers)
      setAddedSubscriber(result.table.subscribers.length === 1 ? result.table.subscribers[0].id : "")
      setBaseline(Object.fromEntries(result.table.days.map((day) => [dayKey(day), { ...day.quantities }])))
      setSuggestions(result.table.suggestions)
      setProblem("")
    })
    return () => {
      cancel = true
    }
  }, [enabled, clientKey, from, to])

  const shownColumns = columns
  const severalAddresses = new Set(days.map((day) => day.address)).size > 1

  function setQuantity(index: number, key: string, raw: string) {
    const text = raw.trim()
    const quantity = text === "" ? 0 : Number(text)
    if (text !== "" && (!Number.isInteger(quantity) || quantity < 0 || quantity > 999)) return
    setDays((current) =>
      current.map((day, dayIndex) =>
        dayIndex === index ? { ...day, quantities: { ...day.quantities, [key]: quantity } } : day,
      ),
    )
  }

  function addDay() {
    const date = addedDay
    const subscriberId = subscribers.length === 1 ? subscribers[0].id : addedSubscriber
    if (!date) {
      setProblem("Выберите дату.")
      return
    }
    if (date < from || date > to) {
      setProblem("Дата вне выбранного периода.")
      return
    }
    if (!subscriberId) {
      setProblem("Выберите адрес.")
      return
    }
    if (days.some((day) => day.day === date && day.subscriberId === subscriberId)) {
      setProblem("Эта дата уже есть.")
      return
    }
    const address = subscribers.find((subscriber) => subscriber.id === subscriberId)?.address ?? ""
    setDays((current) =>
      [...current, { subscriberId, day: date, address, quantities: {} }].sort(
        (left, right) => left.day.localeCompare(right.day) || left.address.localeCompare(right.address, "de"),
      ),
    )
    setBaseline((current) => ({ ...current, [`${subscriberId}|${date}`]: {} }))
    setAddedDay("")
    setProblem("")
    setMessage("")
  }

  function addColumn() {
    const name = newName.trim()
    if (!name) return
    const known = shownColumns.some((column) => column.name.toLocaleLowerCase("de-DE") === name.toLocaleLowerCase("de-DE"))
    if (known) {
      setProblem("Такая позиция уже есть в таблице.")
      return
    }
    setColumns((current) => [...current, { key: `new:${Date.now()}`, name, article: "" }])
    setNewName("")
    setAddKey((current) => current + 1)
    setProblem("")
  }

  function save() {
    const changed = days.flatMap((day) => {
      const before = baseline[dayKey(day)] ?? {}
      const lines = shownColumns.flatMap((column) => {
        const quantity = day.quantities[column.key] ?? 0
        if (quantity < 1) return []
        return [{ name: column.name, article: column.article, quantity }]
      })
      if (sameQuantities(before, day.quantities, shownColumns)) return []
      return [{ subscriberId: day.subscriberId, day: day.day, lines }]
    })
    if (changed.length === 0) {
      setMessage("Изменений нет.")
      setProblem("")
      return
    }
    const empty = changed.find((day) => day.lines.length === 0)
    if (empty) {
      setProblem(`${formatDay(empty.day)}: оставьте хотя бы одну позицию.`)
      setMessage("")
      return
    }
    setMessage("")
    setProblem("")
    startTransition(async () => {
      const result = await saveMonthOrders({ days: changed })
      if (!result.ok) {
        setProblem(result.error)
        return
      }
      setBaseline(Object.fromEntries(days.map((day) => [dayKey(day), positiveQuantities(day.quantities)])))
      setMessage(result.changed ? "Заказы сохранены." : "Изменений нет.")
      if (result.changed) onSaved()
    })
  }

  return (
    <section className="flex flex-col gap-3 print:hidden">
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-semibold tracking-tight">Заказы по датам</h2>
        <p className="text-sm text-muted-foreground">
          {formatDay(from)} – {formatDay(to)}. Ноль убирает позицию из этого дня. Доставка в счёте считается отдельно.
        </p>
      </div>
      {loading ? <p className="text-sm text-muted-foreground">Открываем заказы…</p> : null}
      {subscribers.length > 0 ? (
        <div className="flex flex-wrap items-end gap-2">
          {subscribers.length > 1 ? (
            <label className="flex flex-col gap-1 text-sm">
              Адрес
              <select
                value={addedSubscriber}
                onChange={(event) => setAddedSubscriber(event.target.value)}
                className="h-9 rounded-lg border border-input bg-transparent px-2"
              >
                <option value="">Выберите адрес</option>
                {subscribers.map((subscriber) => (
                  <option key={subscriber.id} value={subscriber.id}>
                    {subscriber.address || "Без адреса"}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <label className="flex flex-col gap-1 text-sm">
            Дата
            <input
              type="date"
              min={from}
              max={to}
              value={addedDay}
              onChange={(event) => setAddedDay(event.target.value)}
              className="h-9 rounded-lg border border-input bg-transparent px-2"
            />
          </label>
          <Button type="button" variant="outline" onClick={addDay}>
            Добавить дату
          </Button>
        </div>
      ) : null}
      {!loading && days.length === 0 && subscribers.length > 0 ? (
        <p className="text-sm text-muted-foreground">В этом периоде пока нет заказов. Добавьте дату, укажите количество и сохраните.</p>
      ) : null}
      {problem ? <p className="text-sm text-destructive">{problem}</p> : null}
      {message ? <p className="text-sm">{message}</p> : null}
      {days.length > 0 ? (
        <div className="overflow-x-auto rounded-xl border">
          <table className="summary-zebra w-full min-w-max border-collapse text-sm">
            <thead>
              <tr className="border-b bg-muted/40 text-left">
                <th className="sticky left-0 bg-muted/40 px-3 py-2 font-medium">Дата</th>
                <th className="bg-muted/40 px-3 py-2 font-medium">День</th>
                {shownColumns.map((column) => (
                  <th key={column.key} className="px-3 py-2 text-right font-medium">
                    {column.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {days.map((day, index) => (
                <tr key={dayKey(day)} className="border-b last:border-b-0">
                  <th className="sticky left-0 bg-inherit px-3 py-2 text-left font-medium whitespace-nowrap">
                    {formatDay(day.day)}
                    {severalAddresses && day.address ? (
                      <span className="mt-0.5 block text-xs font-normal text-muted-foreground">{day.address}</span>
                    ) : null}
                  </th>
                  <td className="px-3 py-2 font-medium">{weekdayShort(day.day)}</td>
                  {shownColumns.map((column) => {
                    const quantity = day.quantities[column.key] ?? 0
                    return (
                      <td key={column.key} className="px-2 py-1.5 text-right">
                        <input
                          value={quantity > 0 ? String(quantity) : ""}
                          inputMode="numeric"
                          placeholder="0"
                          aria-label={`${column.name} ${formatDay(day.day)}`}
                          className="h-9 w-16 rounded-lg border border-input bg-transparent px-2 text-right tabular-nums"
                          onChange={(event) => setQuantity(index, column.key, event.target.value)}
                        />
                      </td>
                    )
                  })}
                </tr>
              ))}
              <tr className="bg-muted/20">
                <th className="sticky left-0 bg-muted/20 px-3 py-2 text-left font-medium">Итого</th>
                <td className="bg-muted/20" />
                {shownColumns.map((column) => (
                  <td key={column.key} className="px-3 py-2 text-right font-medium tabular-nums">
                    {days.reduce((sum, day) => sum + (day.quantities[column.key] ?? 0), 0)}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      ) : null}
      {days.length > 0 ? (
        <div className="flex flex-wrap items-end gap-2">
          <ProductNameField
            key={addKey}
            name="month-order-new"
            suggestions={suggestions}
            label="Новая позиция"
            placeholder="Новая позиция"
            onValueChange={setNewName}
          />
          <Button type="button" variant="outline" onClick={addColumn}>
            Добавить позицию
          </Button>
          <Button type="button" disabled={pending} onClick={save}>
            Сохранить заказы
          </Button>
        </div>
      ) : null}
    </section>
  )
}

function dayKey(day: MonthOrderDay) {
  return `${day.subscriberId}|${day.day}`
}

function positiveQuantities(quantities: Record<string, number>) {
  return Object.fromEntries(Object.entries(quantities).filter(([, quantity]) => quantity > 0))
}

function sameQuantities(before: Record<string, number>, after: Record<string, number>, columns: Column[]) {
  return columns.every((column) => (before[column.key] ?? 0) === (after[column.key] ?? 0))
}

const WEEKDAYS = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"]

function formatDay(isoDate: string) {
  const [year, month, day] = isoDate.split("-")
  if (!year || !month || !day) return isoDate
  return `${day}.${month}.${year}`
}

function weekdayShort(isoDate: string) {
  const [year, month, day] = isoDate.split("-").map(Number)
  if (!year || !month || !day) return ""
  const date = new Date(Date.UTC(year, month - 1, day))
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return ""
  return WEEKDAYS[date.getUTCDay()] ?? ""
}
