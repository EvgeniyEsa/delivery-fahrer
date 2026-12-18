"use client"

import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"

import { catalogProductNames, duplicateTourStop, rescheduleTourStop, saveRouteStopLines, type RouteCardLine } from "@/app/(dashboard)/routes/actions"
import { ProductNameField } from "@/components/product-name-field"
import { formatDeliveryDay } from "@/lib/delivery-date"
import { BAKERY_COLOR, type DriverBakery } from "@/lib/product-photos"

type DraftLine = {
  name: string
  baseName: string
  article: string
  quantity: string
  image: string
  bakery: DriverBakery | ""
  addition: boolean
}

export function RouteStopEditor({
  stopId,
  day,
  customer,
  lines,
  onSaved,
  onMoved,
}: {
  stopId: string
  day: string
  customer: string
  lines: RouteCardLine[]
  onSaved: () => void
  onMoved: () => void
}) {
  const router = useRouter()
  const [rows, setRows] = useState<DraftLine[]>(() =>
    lines.map((line) => ({
      name: line.name,
      baseName: line.name,
      article: line.article,
      quantity: String(line.quantity),
      image: line.image,
      bakery: line.bakery,
      addition: line.addition,
    })),
  )
  const [addedName, setAddedName] = useState("")
  const [addedQty, setAddedQty] = useState("")
  const [nextDay, setNextDay] = useState(day)
  const [copying, setCopying] = useState(false)
  const [copyDay, setCopyDay] = useState("")
  const copyDate = useRef<HTMLInputElement>(null)
  const [suggestions, setSuggestions] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    let cancel = false
    catalogProductNames()
      .then((names) => {
        if (!cancel) setSuggestions(names)
      })
      .catch(() => {
        if (!cancel) setSuggestions([])
      })
    return () => {
      cancel = true
    }
  }, [])

  function draftLines() {
    const payload = rows.flatMap((row) => {
      const quantity = Number(row.quantity.trim())
      if (!row.name.trim() || !Number.isInteger(quantity) || quantity < 1) return []
      return [{ name: row.name.trim(), article: row.name.trim() === row.baseName ? row.article : "", quantity }]
    })
    const extra = Number(addedQty.trim())
    if (addedName.trim() && Number.isInteger(extra) && extra >= 1) {
      payload.push({ name: addedName.trim(), article: "", quantity: extra })
    }
    return payload
  }

  async function saveLines() {
    setBusy(true)
    setMessage(null)
    const payload = draftLines()
    const result = await saveRouteStopLines(stopId, payload)
    setBusy(false)
    if (!result.ok) {
      setMessage(result.error)
      return
    }
    setAddedName("")
    setAddedQty("")
    setMessage("Позиции сохранены.")
    onSaved()
    router.refresh()
  }

  async function moveDay() {
    setBusy(true)
    setMessage(null)
    const result = await rescheduleTourStop(stopId, nextDay)
    setBusy(false)
    if (!result.ok) {
      setMessage(result.error)
      return
    }
    onMoved()
    router.refresh()
  }

  function openCopy() {
    setCopying(true)
    setCopyDay("")
    setMessage(null)
    queueMicrotask(() => {
      const input = copyDate.current
      if (!input) return
      input.focus()
      try {
        input.showPicker()
      } catch {
        // The calendar opens from the date field when the browser allows it.
      }
    })
  }

  async function copyOrder() {
    setBusy(true)
    setMessage(null)
    const result = await duplicateTourStop(stopId, copyDay, draftLines())
    setBusy(false)
    if (!result.ok) {
      setMessage(result.error)
      return
    }
    setCopying(false)
    setMessage(`Заказ скопирован на ${formatDeliveryDay(copyDay)}. Этот день остался.`)
    onSaved()
    router.refresh()
  }

  return (
    <div className="mt-2 flex flex-col gap-2 border-t pt-2">
      {rows.map((row, index) => (
        <div
          key={`${row.baseName}-${index}`}
          className={`flex items-center gap-2 rounded-md px-1 py-0.5 ${
            row.addition
              ? "bg-amber-300 text-neutral-950"
              : row.bakery
                ? `${BAKERY_COLOR[row.bakery]} text-neutral-950`
                : ""
          }`}
        >
          {row.image ? (
            <img src={row.image} alt="" className="size-12 shrink-0 rounded-md object-cover" />
          ) : (
            <span className="block size-12 shrink-0 rounded-md bg-black/5" />
          )}
          <ProductNameField
            name={`route-name-${index}`}
            defaultValue={row.baseName}
            suggestions={suggestions}
            label="Название"
            onValueChange={(name) => {
              setRows((current) => current.map((item, itemIndex) => (itemIndex === index ? { ...item, name } : item)))
            }}
          />
          <input
            value={row.quantity}
            inputMode="numeric"
            aria-label="Количество"
            onChange={(event) => {
              const quantity = event.target.value
              setRows((current) => current.map((item, itemIndex) => (itemIndex === index ? { ...item, quantity } : item)))
            }}
            className="h-11 w-16 shrink-0 rounded-lg border border-input bg-white px-2 text-right text-sm text-neutral-950"
          />
        </div>
      ))}
      <div className="flex items-center gap-2">
        <span className="block size-12 shrink-0" />
        <ProductNameField
          name="route-new-name"
          suggestions={suggestions}
          label="Новая позиция"
          placeholder="Новая позиция"
          onValueChange={setAddedName}
        />
        <input
          value={addedQty}
          inputMode="numeric"
          aria-label="Количество новой позиции"
          placeholder="0"
          onChange={(event) => setAddedQty(event.target.value)}
          className="h-11 w-16 shrink-0 rounded-lg border border-input bg-white px-2 text-right text-sm text-neutral-950"
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="date"
          value={nextDay}
          aria-label={`Новая дата для ${customer}`}
          onChange={(event) => setNextDay(event.target.value)}
          className="h-11 rounded-lg border border-input bg-white px-2 text-sm text-neutral-950"
        />
        <button
          type="button"
          disabled={busy || !nextDay || nextDay === day}
          onClick={() => void moveDay()}
          className="h-11 rounded-lg border border-input bg-white px-3 text-sm text-neutral-950 disabled:opacity-50"
        >
          Перенести
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={openCopy}
          className="h-11 rounded-lg border border-input bg-white px-3 text-sm text-neutral-950 disabled:opacity-50"
        >
          Дублировать
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void saveLines()}
          className="h-11 rounded-lg bg-neutral-950 px-3 text-sm text-white disabled:opacity-50"
        >
          Сохранить позиции
        </button>
      </div>
      {copying ? (
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={copyDate}
            type="date"
            value={copyDay}
            aria-label={`Дата копии для ${customer}`}
            onChange={(event) => setCopyDay(event.target.value)}
            className="h-11 rounded-lg border border-input bg-white px-2 text-sm text-neutral-950"
          />
          <button
            type="button"
            disabled={busy || !copyDay || copyDay === day}
            onClick={() => void copyOrder()}
            className="h-11 rounded-lg bg-neutral-950 px-3 text-sm text-white disabled:opacity-50"
          >
            Сохранить
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => setCopying(false)}
            className="h-11 rounded-lg px-3 text-sm text-neutral-950 disabled:opacity-50"
          >
            Отмена
          </button>
        </div>
      ) : null}
      {message ? <p className="text-xs">{message}</p> : null}
    </div>
  )
}
