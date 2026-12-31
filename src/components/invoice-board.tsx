"use client"

import { useEffect, useRef, useState, useTransition, type FormEvent } from "react"
import { Folder } from "lucide-react"

import { createInvoice, deleteInvoice, prepareInvoiceDraft, reviseInvoice, sendMonthlyInvoices, sendSavedInvoice, setInvoiceSentMark } from "@/app/(dashboard)/invoices/actions"
import { AmazonInvoiceUpload } from "@/components/amazon-invoice-upload"
import { InvoiceDocument } from "@/components/invoice-document"
import { MonthOrderTable } from "@/components/month-order-table"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  formatEuro,
  formatGrossInput,
  invoiceLineFromDraft,
  lineFromGross,
  invoiceTotals,
  parseGross,
  storedInvoiceDraftFits,
  type Invoice,
  type InvoiceDraft,
} from "@/lib/invoice-math"
import { cn } from "cn"

export function InvoiceBoard({
  invoices,
  clients,
  waiting = [],
  nextNumber,
  defaultFrom,
  defaultTo,
  currentYear,
  currentMonth,
  mailing,
}: {
  invoices: Invoice[]
  clients: Array<{ key: string; number: number; name: string; segment: "b2c" | "b2b" }>
  waiting?: Array<{ customerName: string; periodLabel: string; reason: string; segment: "b2c" | "b2b" }>
  nextNumber: string
  defaultFrom: string
  defaultTo: string
  currentYear: number
  currentMonth: number
  mailing: {
    year: number
    month: number
    label: string
    scheduled: boolean
    items: Array<{
      id: string
      number: string
      customerName: string
      email: string
      sentAt: string | null
    }>
  }
}) {
  const [segment, setSegment] = useState<"b2c" | "b2b">("b2c")
  const [clientKey, setClientKey] = useState(clients.find((client) => client.segment === "b2c")?.key ?? clients[0]?.key ?? "")
  const [from, setFrom] = useState(defaultFrom)
  const [to, setTo] = useState(defaultTo)
  const [draft, setDraft] = useState<InvoiceDraft | null>(null)
  const [discount, setDiscount] = useState("")
  const [prices, setPrices] = useState<Record<string, string>>({})
  const [customerName, setCustomerName] = useState("")
  const [invoiceNumber, setInvoiceNumber] = useState("")
  const [extras, setExtras] = useState<ExtraLine[]>([])
  const [editing, setEditing] = useState<InvoiceEdit | null>(null)
  const [selected, setSelected] = useState("")
  const [extra, setExtra] = useState<Invoice[]>([])
  const [removed, setRemoved] = useState<Set<string>>(new Set())
  const [error, setError] = useState("")
  const [sendNotice, setSendNotice] = useState("")
  const [newestFirst, setNewestFirst] = useState(true)
  const [pending, startTransition] = useTransition()
  const [ready, setReady] = useState(false)
  const [reveal, setReveal] = useState(0)

  useEffect(() => {
    const saved = readInvoiceWork()
    if (saved) {
      setSegment(saved.segment)
      setClientKey(saved.clientKey)
      setFrom(saved.from)
      setTo(saved.to)
      setDraft(
        saved.draft &&
          storedInvoiceDraftFits(saved.draft, {
            clientKey: saved.clientKey,
            from: saved.from,
            to: saved.to,
          })
          ? saved.draft
          : null,
      )
      setDiscount(saved.discount)
      setPrices(saved.prices)
      setCustomerName(saved.customerName)
      setExtras(saved.extras)
      const editingLeft = saved.editing && invoices.some((invoice) => invoice.id === saved.editing?.id) ? saved.editing : null
      const keptDraft =
        saved.draft &&
        storedInvoiceDraftFits(saved.draft, {
          clientKey: saved.clientKey,
          from: saved.from,
          to: saved.to,
        })
          ? saved.draft
          : null
      const selectedLeft =
        saved.selected === "draft"
          ? keptDraft
            ? "draft"
            : ""
          : invoices.some((invoice) => invoice.id === saved.selected)
            ? saved.selected
            : keptDraft
              ? "draft"
              : ""
      setEditing(editingLeft)
      setSelected(selectedLeft)
    }
    setReady(true)
  }, [])

  useEffect(() => {
    if (!reveal) return
    document.getElementById("rechnung")?.scrollIntoView({ behavior: "smooth", block: "start" })
  }, [reveal, selected])

  useEffect(() => {
    if (!ready) return
    writeInvoiceWork({
      segment,
      clientKey,
      from,
      to,
      draft,
      discount,
      prices,
      customerName,
      extras,
      editing,
      selected,
    })
  }, [ready, segment, clientKey, from, to, draft, discount, prices, customerName, extras, editing, selected])

  const known = new Set(invoices.map((invoice) => invoice.id))
  const overrides = new Map(extra.map((invoice) => [invoice.id, invoice]))
  const saved = [
    ...invoices.map((invoice) => overrides.get(invoice.id) ?? invoice),
    ...extra.filter((invoice) => !known.has(invoice.id)),
  ].filter((invoice) => !removed.has(invoice.id))
  const segmentClients = clients.filter((client) => client.segment === segment)
  const segmentInvoices = saved.filter((invoice) => invoiceSegment(invoice, clients) === segment)
  const segmentWaiting = waiting.filter((item) => item.segment === segment)
  const segmentMailing = {
    ...mailing,
    items: mailing.items.flatMap((item) => {
      const invoice = saved.find((entry) => entry.id === item.id)
      if (!invoice || invoiceSegment(invoice, clients) !== segment) return []
      return [{
        ...item,
        issuedOn: invoice.issuedOn,
        periodLabel: invoice.periodLabel,
        paid: invoice.paid === true,
      }]
    }),
  }
  const preview = draft
    ? draftInvoice(draft, prices, draft.discountPercent, draft.customerName, [])
    : null
  const picked =
    selected === "draft" && preview
      ? preview
      : saved.find((invoice) => invoice.id === selected) ?? null
  const shown = picked && invoiceSegment(picked, clients) === segment ? picked : null
  const edited = editing && shown && editing.id === shown.id ? invoiceFromEdit(shown, editing) : null
  const documentInvoice = edited ?? shown
  const missingPrice = draft
    ? draft.lines.filter((line) => parseGross(prices[line.key] ?? "") == null).length
    : 0

  function chooseSegment(next: "b2c" | "b2b") {
    setSegment(next)
    const list = clients.filter((client) => client.segment === next)
    if (!list.some((client) => client.key === clientKey)) setClientKey(list[0]?.key ?? "")
    if (selected === "draft" && draft?.segment !== next) {
      setDraft(null)
      setSelected("")
      return
    }
    const current = saved.find((invoice) => invoice.id === selected)
    if (current && invoiceSegment(current, clients) !== next) setSelected("")
  }

  function assemble(event: FormEvent) {
    event.preventDefault()
    setError("")
    startTransition(async () => {
      const result = await prepareInvoiceDraft({ clientKey, from, to })
      if (!result.ok) {
        setError(result.error)
        return
      }
      setDraft(result.draft)
      setPrices(Object.fromEntries(result.draft.lines.map((line) => [line.key, line.gross])))
      setCustomerName(result.draft.customerName)
      setExtras([])
      setDiscount(result.draft.discountPercent > 0 ? String(result.draft.discountPercent).replace(".", ",") : "")
      setSelected("draft")
      setReveal((current) => current + 1)
    })
  }

  function refreshDraft() {
    if (!draft) return
    setError("")
    startTransition(async () => {
      const result = await prepareInvoiceDraft({ clientKey, from, to })
      if (!result.ok) {
        setError(result.error)
        return
      }
      setDraft(result.draft)
      setPrices(Object.fromEntries(result.draft.lines.map((line) => [line.key, line.gross])))
      setCustomerName(result.draft.customerName)
      setSelected("draft")
    })
  }

  function save() {
    if (!draft) return
    const number = invoiceNumber.trim()
    if (!number) {
      setError("Укажите номер счёта.")
      return
    }
    if (!window.confirm(`Сохранить счёт? Номер ${number} присвоится только сейчас.`)) return
    setError("")
    startTransition(async () => {
      const result = await createInvoice({
        clientKey: draft.clientKey,
        from: draft.from,
        to: draft.to,
        prices,
        discountPercent: draft.discountPercent,
        customerName: draft.customerName,
        extras: [],
        number,
      })
      if (!result.ok) {
        setError(result.error)
        return
      }
      setExtra((current) => [result.invoice, ...current])
      setDraft(null)
      setInvoiceNumber("")
      setSelected(result.invoice.id)
      setSendNotice("")
    })
  }

  function startEdit(invoice: Invoice) {
    setEditing({
      id: invoice.id,
      name: invoice.customerName,
      lines: invoice.lines.map((line, index) => ({
        id: `${invoice.id}-${index}`,
        name: line.name,
        quantity: String(line.quantity),
        price: line.unitNet == null ? "" : formatGrossInput(line.unitNet),
        discount: line.discountPercent ?? 0,
      })),
    })
    setError("")
  }

  function updateEditedLine(id: string, patch: Partial<InvoiceEditLine>) {
    setEditing((current) =>
      current
        ? { ...current, lines: current.lines.map((line) => (line.id === id ? { ...line, ...patch } : line)) }
        : current,
    )
  }

  function saveEdit() {
    if (!editing) return
    const lines = editing.lines.flatMap((line) => {
      const quantity = extraQuantity(line.quantity)
      if (!line.name.trim() || quantity == null) return []
      return [{ name: line.name, quantity, gross: line.price, discountPercent: line.discount }]
    })
    if (lines.length !== editing.lines.length) {
      setError("У каждой позиции нужны название, количество и цена.")
      return
    }
    setError("")
    startTransition(async () => {
      const result = await reviseInvoice({ id: editing.id, customerName: editing.name, lines })
      if (!result.ok) {
        setError(result.error)
        return
      }
      setExtra((current) => [result.invoice, ...current.filter((item) => item.id !== result.invoice.id)])
      setEditing(null)
      setSelected(result.invoice.id)
    })
  }

  function openInvoice(id: string) {
    setSelected(id)
    setSendNotice("")
    setReveal((current) => current + 1)
  }

  function sendOne(invoice: Invoice) {
    setError("")
    setSendNotice("")
    startTransition(async () => {
      const result = await sendSavedInvoice(invoice.id)
      if (!result.ok) {
        setError(result.error)
        return
      }
      setSendNotice("Счёт отправлен.")
    })
  }

  function remove(id: string) {
    if (!window.confirm("Удалить этот счёт?")) return
    setError("")
    startTransition(async () => {
      const result = await deleteInvoice(id)
      if (!result.ok) {
        setError(result.error)
        return
      }
      setRemoved((current) => new Set(current).add(id))
      setExtra((current) => current.filter((invoice) => invoice.id !== id))
      setSelected("")
    })
  }

  return (
    <div className="flex flex-col gap-6">
      <style>{`
        @media print {
          body * { visibility: hidden; }
          #rechnung, #rechnung * { visibility: visible; }
          #rechnung {
            position: absolute;
            left: 0;
            top: 0;
            width: 190mm;
            max-width: none;
            box-shadow: none;
          }
        }
      `}</style>
      <div className="flex flex-wrap gap-2 print:hidden">
        {([
          ["b2c", "B2C"],
          ["b2b", "B2B"],
        ] as const).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => chooseSegment(id)}
            className={`h-9 rounded-lg px-3 text-sm ${segment === id ? "bg-foreground text-background" : "bg-muted"}`}
          >
            {label}
          </button>
        ))}
      </div>
      <form onSubmit={assemble} className="flex flex-wrap items-end gap-3 print:hidden">
        <ClientPicker
          clients={segmentClients}
          value={clientKey}
          onChange={(next) => {
            setClientKey(next)
            setDraft(null)
            setSelected("")
          }}
        />
        <InvoicePeriodPicker
          from={from}
          to={to}
          onChange={(nextFrom, nextTo) => {
            setFrom(nextFrom)
            setTo(nextTo)
            setDraft(null)
            setSelected("")
          }}
        />
        <Button type="submit" disabled={pending || !segmentClients.some((client) => client.key === clientKey)}>
          Собрать
        </Button>
        <Button type="button" variant="outline" onClick={() => window.print()}>
          Печать
        </Button>
      </form>
      {error ? <p className="text-sm text-destructive print:hidden">{error}</p> : null}
      <AmazonInvoiceUpload
        segment={segment}
        from={from}
        to={to}
        nextNumber={nextNumber}
        manualNumber
        onCreated={(invoice) => {
          setExtra((current) => [invoice, ...current.filter((item) => item.id !== invoice.id)])
          setSelected(invoice.id)
        }}
      />
      {segmentWaiting.length > 0 ? (
        <div className="flex flex-col gap-2 rounded-xl border bg-card p-4 text-sm print:hidden">
          <p className="font-medium">Ждут цену</p>
          <ul className="flex flex-col gap-2">
            {segmentWaiting.slice(0, 20).map((item) => (
              <li key={`${item.customerName}-${item.periodLabel}`}>
                <span className="font-medium">{item.customerName}</span>
                <span className="text-muted-foreground"> · {item.periodLabel}</span>
                <span className="block text-muted-foreground">{item.reason}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <InvoiceMailing mailing={segmentMailing} journal={segment === "b2b"} onOpen={openInvoice} />

      <div className="grid items-start gap-6 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <div className="flex flex-col gap-3 print:hidden">
          <div className="flex items-center justify-between gap-2">
            <div className="text-sm font-medium">Папка счетов</div>
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => setNewestFirst((current) => !current)}
            >
              {newestFirst ? "Новые годы сверху" : "Старые годы сверху"}
            </Button>
          </div>
          {draft ? (
            <InvoicePick
              active={selected === "draft"}
              number="Черновик"
              customer={draft.customerName}
              detail={draft.periodLabel}
              onClick={() => setSelected("draft")}
            />
          ) : null}
          <InvoiceFolder
            years={invoiceYears(segmentInvoices, currentYear, currentMonth, newestFirst)}
            activeId={shown?.id ?? ""}
            onSelect={openInvoice}
          />
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <MonthOrderTable
            clientKey={clientKey}
            customer={segmentClients.find((client) => client.key === clientKey)?.name ?? ""}
            from={from}
            to={to}
            enabled={ready}
            onSaved={refreshDraft}
            onPeriodChange={(nextFrom, nextTo) => {
              setFrom(nextFrom)
              setTo(nextTo)
              setDraft(null)
              setSelected("")
            }}
          />
          {selected === "draft" && draft ? (
            <div className="flex flex-col gap-3 print:hidden">
              {draft.warnings.map((warning) => (
                <p key={warning} className="text-sm text-muted-foreground">
                  {warning}
                </p>
              ))}
              {draft.deliveryDays?.length ? (
                <p className="text-sm text-muted-foreground">
                  Доставки в счёте: {draft.deliveryDays.map((day) => formatInvoiceDay(day)).join(", ")}
                </p>
              ) : null}
              {draft.lines
                .filter((line) => line.note)
                .map((line) => (
                  <p key={line.key} className="text-sm text-muted-foreground">
                    {line.name}: {line.note}
                  </p>
                ))}
              <div className="flex flex-wrap items-end gap-3">
                <div className="grid gap-1">
                  <Label htmlFor="invoice-number">Номер счёта</Label>
                  <Input
                    id="invoice-number"
                    value={invoiceNumber}
                    onChange={(event) => setInvoiceNumber(event.target.value)}
                    placeholder="R26-1824"
                    className="w-36"
                  />
                </div>
                <Button type="button" disabled={pending || missingPrice > 0 || !draft.customerName.trim()} onClick={save}>
                  Сохранить счёт
                </Button>
                <p className="text-xs text-muted-foreground">
                  Цены из прайса пекарни. Номер впишите сами. Скидка берётся с карточки и не касается доставки.
                </p>
              </div>
            </div>
          ) : null}
          {editing && shown && editing.id === shown.id ? (
            <div className="flex flex-col gap-3 print:hidden">
              <div className="grid max-w-md gap-1">
                <Label htmlFor="saved-invoice-name">Имя</Label>
                <Input
                  id="saved-invoice-name"
                  value={editing.name}
                  onChange={(event) => setEditing((current) => (current ? { ...current, name: event.target.value } : current))}
                />
              </div>
              {editing.lines.map((line) => (
                <div key={line.id} className="grid grid-cols-[minmax(0,1fr)_4rem_7rem_auto] items-center gap-2">
                  <Input
                    value={line.name}
                    aria-label="Позиция"
                    onChange={(event) => updateEditedLine(line.id, { name: event.target.value })}
                  />
                  <Input
                    value={line.quantity}
                    inputMode="numeric"
                    aria-label="Количество"
                    className="text-right"
                    onChange={(event) => updateEditedLine(line.id, { quantity: event.target.value })}
                  />
                  <Input
                    value={line.price}
                    inputMode="decimal"
                    aria-label="Цена"
                    onChange={(event) => updateEditedLine(line.id, { price: event.target.value })}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setEditing((current) =>
                        current ? { ...current, lines: current.lines.filter((item) => item.id !== line.id) } : current,
                      )
                    }
                  >
                    Убрать
                  </Button>
                </div>
              ))}
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() =>
                    setEditing((current) =>
                      current
                        ? {
                            ...current,
                            lines: [...current.lines, { id: `edit-${Date.now()}`, name: "", quantity: "1", price: "", discount: 0 }],
                          }
                        : current,
                    )
                  }
                >
                  Добавить позицию
                </Button>
                <Button type="button" disabled={pending || !editing.name.trim()} onClick={saveEdit}>
                  Сохранить изменения
                </Button>
                <Button type="button" variant="outline" onClick={() => setEditing(null)}>
                  Отмена
                </Button>
              </div>
            </div>
          ) : null}
          {documentInvoice ? (
            <div className="overflow-x-auto">
              <InvoiceDocument invoice={documentInvoice} />
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              Соберите счёт: выберите клиента и период.
            </p>
          )}
          {shown && shown.id !== "draft" && editing?.id !== shown.id ? (
            <div className="flex flex-col gap-2 print:hidden">
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" disabled={pending} onClick={() => sendOne(shown)}>
                  Отправить счёт
                </Button>
                {shown.source === "subscription" ? (
                  <>
                    <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => startEdit(shown)}>
                      Изменить
                    </Button>
                    <Button type="button" variant="destructive" size="sm" disabled={pending} onClick={() => remove(shown.id)}>
                      Удалить
                    </Button>
                  </>
                ) : null}
              </div>
              {sendNotice ? <p className="text-sm text-muted-foreground">{sendNotice}</p> : null}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}

function InvoicePeriodPicker({
  from,
  to,
  onChange,
}: {
  from: string
  to: string
  onChange: (from: string, to: string) => void
}) {
  const rootRef = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [month, setMonth] = useState(from.slice(0, 7))
  const [pendingFrom, setPendingFrom] = useState<string | null>(null)
  const [hover, setHover] = useState<string | null>(null)
  const start = pendingFrom
  const end = pendingFrom && hover && hover !== pendingFrom ? hover : null
  const rangeStart = end ? (start && start < end ? start : end) : start
  const rangeEnd = end ? (start && start < end ? end : start) : start

  useEffect(() => {
    if (!open) return
    function onPointer(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false)
        setPendingFrom(null)
      }
    }
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return
      setOpen(false)
      setPendingFrom(null)
    }
    document.addEventListener("mousedown", onPointer)
    document.addEventListener("keydown", onKey)
    return () => {
      document.removeEventListener("mousedown", onPointer)
      document.removeEventListener("keydown", onKey)
    }
  }, [open])

  function toggle() {
    setOpen((current) => {
      const next = !current
      if (next) setMonth((from || to).slice(0, 7))
      return next
    })
    setPendingFrom(null)
  }

  function pick(day: string) {
    if (!pendingFrom) {
      setPendingFrom(day)
      return
    }
    const nextFrom = pendingFrom <= day ? pendingFrom : day
    const nextTo = pendingFrom <= day ? day : pendingFrom
    onChange(nextFrom, nextTo)
    setPendingFrom(null)
    setOpen(false)
  }

  return (
    <div ref={rootRef} className="relative flex items-end gap-3">
      <div className="flex flex-col gap-1 text-sm">
        <Label>С</Label>
        <button
          type="button"
          onClick={toggle}
          className="h-8 min-w-32 rounded-lg border border-input bg-transparent px-2.5 text-left text-sm tabular-nums"
        >
          {formatInvoiceDay(pendingFrom ?? from)}
        </button>
      </div>
      <div className="flex flex-col gap-1 text-sm">
        <Label>По</Label>
        <button
          type="button"
          onClick={toggle}
          className="h-8 min-w-32 rounded-lg border border-input bg-transparent px-2.5 text-left text-sm tabular-nums"
        >
          {pendingFrom ? "…" : formatInvoiceDay(to)}
        </button>
      </div>
      {open ? (
        <div className="absolute top-full left-0 z-30 mt-2 w-72 rounded-xl border bg-popover p-3 shadow-lg">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              aria-label="Предыдущий месяц"
              className="flex size-8 items-center justify-center rounded-lg border text-lg"
              onClick={() => setMonth((current) => shiftInvoiceMonth(current, -1))}
            >
              ‹
            </button>
            <p className="text-sm font-medium capitalize">{invoiceMonthTitle(month)}</p>
            <button
              type="button"
              aria-label="Следующий месяц"
              className="flex size-8 items-center justify-center rounded-lg border text-lg"
              onClick={() => setMonth((current) => shiftInvoiceMonth(current, 1))}
            >
              ›
            </button>
          </div>
          <div className="mt-3 grid grid-cols-7 gap-1 text-center text-xs text-muted-foreground">
            {["пн", "вт", "ср", "чт", "пт", "сб", "вс"].map((day) => (
              <div key={day} className="py-1">
                {day}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {invoiceMonthCells(month).map((day, index) => {
              if (!day) return <div key={`empty-${index}`} />
              const chosen = Boolean(rangeStart && rangeEnd && day >= rangeStart && day <= rangeEnd)
              const saved = !pendingFrom && day >= from && day <= to
              const marked = chosen || saved
              const endpoint = pendingFrom ? day === rangeStart || day === rangeEnd : day === from || day === to
              return (
                <button
                  key={day}
                  type="button"
                  aria-pressed={marked}
                  aria-label={formatInvoiceDay(day)}
                  onMouseEnter={() => setHover(day)}
                  onMouseLeave={() => setHover(null)}
                  onClick={() => pick(day)}
                  className={`flex h-8 items-center justify-center rounded-lg text-sm tabular-nums ${
                    endpoint || (pendingFrom === day && !end)
                      ? "bg-foreground text-background"
                      : marked
                        ? "bg-muted"
                        : "hover:bg-muted"
                  }`}
                >
                  {Number(day.slice(8))}
                </button>
              )
            })}
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            {pendingFrom ? "Теперь выберите дату «По»." : "Сначала дата «С», затем дата «По»."}
          </p>
        </div>
      ) : null}
    </div>
  )
}

function formatInvoiceDay(isoDate: string) {
  const [year, month, day] = isoDate.split("-")
  if (!year || !month || !day) return isoDate
  return `${day}.${month}.${year}`
}

function invoiceMonthCells(month: string) {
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

function shiftInvoiceMonth(month: string, delta: number) {
  const [year, monthNumber] = month.split("-").map(Number)
  if (!year || !monthNumber) return month
  const date = new Date(Date.UTC(year, monthNumber - 1 + delta, 1))
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`
}

function invoiceMonthTitle(month: string) {
  const [year, monthNumber] = month.split("-").map(Number)
  if (!year || !monthNumber) return month
  return new Intl.DateTimeFormat("ru-RU", {
    month: "long",
    year: "numeric",
    timeZone: "Europe/Berlin",
  }).format(new Date(Date.UTC(year, monthNumber - 1, 1, 12)))
}

const MONTHS = [
  "Январь",
  "Февраль",
  "Март",
  "Апрель",
  "Май",
  "Июнь",
  "Июль",
  "Август",
  "Сентябрь",
  "Октябрь",
  "Ноябрь",
  "Декабрь",
]

function compactDay(iso: string) {
  const value = iso.includes("T") ? iso : `${iso}T12:00:00Z`
  const date = new Date(value)
  if (!iso || Number.isNaN(date.getTime())) return ""
  return new Intl.DateTimeFormat("de-DE", {
    timeZone: "Europe/Berlin",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date)
}

function sentMark(item: { email: string; sentAt: string | null }) {
  if (!item.sentAt) return item.email || "нет почты"
  const when = compactDay(item.sentAt)
  return item.email ? `отправлен ${when} · ${item.email}` : `отправлен ${when}`
}

function InvoiceMailing({
  mailing,
  journal = false,
  onOpen,
}: {
  mailing: {
    year: number
    month: number
    label: string
    scheduled: boolean
    items: Array<{
      id: string
      number: string
      customerName: string
      email: string
      sentAt: string | null
      issuedOn?: string
      periodLabel?: string
      paid?: boolean
    }>
  }
  journal?: boolean
  onOpen: (id: string) => void
}) {
  const [pending, startTransition] = useTransition()
  const [notice, setNotice] = useState("")
  const ready = mailing.items.filter((item) => Boolean(item.email) && !item.sentAt).length
  const missing = mailing.items.filter((item) => !item.email).length

  function send() {
    setNotice("")
    startTransition(async () => {
      const result = await sendMonthlyInvoices(mailing.year, mailing.month)
      if (!result.ok) {
        setNotice(result.error)
        return
      }
      const skipped = result.skipped ? ` Без почты: ${result.skipped}.` : ""
      setNotice(`Отправлено писем: ${result.sent}.${skipped}`)
    })
  }

  return (
    <section className="flex flex-col gap-3 rounded-xl border bg-card p-4 print:hidden">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-sm font-medium">
            {journal ? "Кому отправлено" : mailing.scheduled ? `Рассылка: ${mailing.label}` : `Счета за ${mailing.label}`}
          </div>
          <p className="text-xs text-muted-foreground">
            {mailing.scheduled
              ? "Сегодня день рассылки. Уходят все сохранённые счета этого месяца."
              : "1-го числа уходят счета за прошлый месяц. Отправить можно и раньше."}
          </p>
        </div>
        <Button type="button" disabled={pending || ready === 0} onClick={send}>
          Отправить счета
        </Button>
      </div>
      {mailing.items.length === 0 ? (
        <p className="text-sm text-muted-foreground">За этот месяц ещё нет сохранённых счетов.</p>
      ) : (
        <ul className="flex flex-col gap-1 text-sm">
          {mailing.items.map((item) => (
            <li
              key={item.id}
              data-paid={item.paid ? "paid" : "unpaid"}
              className={cn(
                "flex flex-wrap gap-x-3 rounded-md px-1",
                item.paid && "bg-green-100 text-green-950",
              )}
            >
              <button
                type="button"
                className="font-medium underline-offset-2 hover:underline"
                aria-label={`Открыть счёт ${item.number}`}
                onClick={() => onOpen(item.id)}
              >
                {item.number}
              </button>
              {journal ? <span>{compactDay(item.issuedOn ?? "")}</span> : null}
              <span>{item.customerName}</span>
              {journal && item.periodLabel ? (
                <span className="text-muted-foreground">{item.periodLabel}</span>
              ) : null}
              <span className={cn("text-muted-foreground", item.paid && "text-green-950")}>
                {sentMark(item)}
              </span>
              <button
                type="button"
                className="underline"
                disabled={pending}
                onClick={() => {
                  startTransition(async () => {
                    const result = await setInvoiceSentMark(item.id, !item.sentAt)
                    if (!result.ok) setNotice(result.error)
                  })
                }}
              >
                {item.sentAt ? "Снять отметку" : "Отметить отправленным"}
              </button>
            </li>
          ))}
        </ul>
      )}
      {missing > 0 ? (
        <p className="text-xs text-muted-foreground">Без почты на карточке счёт не отправляется.</p>
      ) : null}
      {notice ? <p className="text-sm text-muted-foreground">{notice}</p> : null}
    </section>
  )
}

function ClientPicker({
  clients,
  value,
  onChange,
}: {
  clients: Array<{ key: string; number: number; name: string }>
  value: string
  onChange: (key: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const root = useRef<HTMLDivElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const selected = clients.find((client) => client.key === value)
  const needle = query.trim().toLocaleLowerCase("ru")
  const visible = clients.filter((client) => {
    if (!needle) return true
    return `${client.number}. ${client.name}`.toLocaleLowerCase("ru").includes(needle)
  })

  useEffect(() => {
    if (!open) return
    search.current?.focus()
    function onPointer(event: MouseEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false)
    }
    document.addEventListener("mousedown", onPointer)
    document.addEventListener("keydown", onKey)
    return () => {
      document.removeEventListener("mousedown", onPointer)
      document.removeEventListener("keydown", onKey)
    }
  }, [open])

  return (
    <div ref={root} className="relative flex min-w-56 flex-1 flex-col gap-1 text-sm">
      <Label htmlFor="invoice-client">Клиент</Label>
      <button
        id="invoice-client"
        type="button"
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={() => {
          setQuery("")
          setOpen((current) => !current)
        }}
        className="h-8 rounded-lg border border-input bg-background px-2 text-left text-sm"
      >
        {selected ? `${selected.number}. ${selected.name}` : "Выберите клиента"}
      </button>
      {open ? (
        <div className="absolute top-full z-30 mt-1 flex max-h-80 w-full min-w-64 flex-col overflow-hidden rounded-lg border bg-popover text-popover-foreground shadow-md">
          <div className="border-b p-2">
            <Input
              ref={search}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") event.preventDefault()
              }}
              placeholder="Имя или номер"
              aria-label="Поиск клиента"
              className="h-8"
            />
          </div>
          <ul role="listbox" className="overflow-y-auto py-1">
            {visible.length === 0 ? (
              <li className="px-3 py-2 text-muted-foreground">Никого не нашли.</li>
            ) : (
              visible.map((client) => (
                <li key={client.key}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={client.key === value}
                    onClick={() => {
                      onChange(client.key)
                      setOpen(false)
                    }}
                    className={cn(
                      "w-full px-3 py-1.5 text-left hover:bg-muted",
                      client.key === value && "bg-muted font-medium",
                    )}
                  >
                    {client.number}. {client.name}
                  </button>
                </li>
              ))
            )}
          </ul>
        </div>
      ) : null}
    </div>
  )
}

function invoiceSegment(
  invoice: Invoice,
  clients: Array<{ key: string; segment: "b2c" | "b2b" }>,
) {
  if (invoice.segment === "b2b" || invoice.segment === "b2c") return invoice.segment
  const key = (invoice.accountName || invoice.customerName).trim().toLocaleLowerCase("ru")
  return clients.find((client) => client.key === key)?.segment ?? "b2c"
}

function invoiceYears(
  invoices: Invoice[],
  currentYear: number,
  currentMonth: number,
  newestFirst: boolean,
) {
  const buckets = new Map<string, Invoice[]>()
  const add = (year: number, month: number, invoice?: Invoice) => {
    const key = `${year}-${month}`
    const items = buckets.get(key) ?? []
    if (invoice) items.push(invoice)
    buckets.set(key, items)
  }
  add(currentYear, currentMonth)
  for (const invoice of invoices) {
    const date = invoice.issuedOn || invoice.periodFrom
    const [yearText, monthText] = date.split("-")
    const year = Number(yearText)
    const month = Number(monthText)
    if (!year || month < 1 || month > 12) continue
    add(year, month, invoice)
  }
  const years = new Map<number, Array<{ month: number; label: string; invoices: Invoice[] }>>()
  for (const [key, items] of buckets) {
    const [yearText, monthText] = key.split("-")
    const year = Number(yearText)
    const month = Number(monthText)
    const months = years.get(year) ?? []
    months.push({
      month,
      label: MONTHS[month - 1] ?? String(month),
      invoices: [...items].sort((left, right) => right.number.localeCompare(left.number)),
    })
    years.set(year, months)
  }
  const direction = newestFirst ? -1 : 1
  return [...years.entries()]
    .sort((left, right) => (left[0] - right[0]) * direction)
    .map(([year, months]) => ({
      year,
      months: months.sort((left, right) => (left.month - right.month) * direction),
    }))
}

function InvoiceFolder({
  years,
  activeId,
  onSelect,
}: {
  years: ReturnType<typeof invoiceYears>
  activeId: string
  onSelect: (id: string) => void
}) {
  return (
    <div className="flex flex-col gap-3">
      {years.map((year) => (
        <div key={year.year} className="flex flex-col gap-2">
          <div className="flex items-center gap-2 px-1 text-sm font-medium">
            <Folder className="size-4 text-muted-foreground" />
            <span>{year.year}</span>
          </div>
          {year.months.map((month) => (
            <div key={`${year.year}-${month.month}`} className="overflow-hidden rounded-xl border bg-card">
              <div className="flex items-center gap-2 border-b px-3 py-2 text-sm">
                <Folder className="size-4 text-muted-foreground" />
                <span>{month.label}</span>
                <span className="text-xs text-muted-foreground">{month.invoices.length}</span>
              </div>
              {month.invoices.length === 0 ? (
                <p className="px-3 py-3 text-xs text-muted-foreground">Счетов за этот месяц пока нет.</p>
              ) : (
                <div className="flex flex-col p-1">
                  {month.invoices.map((invoice) => (
                    <InvoicePick
                      key={invoice.id}
                      active={activeId === invoice.id}
                      number={invoice.number}
                      customer={invoice.customerName}
                      detail={`${invoice.periodLabel} · ${formatEuro(invoiceTotals(invoice.lines).total)}`}
                      onClick={() => onSelect(invoice.id)}
                    />
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}

function InvoicePick({
  active,
  number,
  customer,
  detail,
  onClick,
}: {
  active: boolean
  number: string
  customer: string
  detail: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "rounded-lg border px-3 py-2 text-left",
        active ? "border-primary bg-primary/5" : "border-transparent hover:bg-muted",
      )}
    >
      <div className="text-sm font-medium">{number}</div>
      <div className="truncate text-xs text-muted-foreground">{customer}</div>
      <div className="text-xs text-muted-foreground">{detail}</div>
    </button>
  )
}

type InvoiceEditLine = {
  id: string
  name: string
  quantity: string
  price: string
  discount: number
}

type InvoiceEdit = {
  id: string
  name: string
  lines: InvoiceEditLine[]
}

function invoiceFromEdit(invoice: Invoice, editing: InvoiceEdit): Invoice {
  return {
    ...invoice,
    customerName: editing.name.trim() || invoice.customerName,
    lines: editing.lines.map((line) => {
      const quantity = extraQuantity(line.quantity)
      const gross = parseGross(line.price)
      if (!line.name.trim() || quantity == null || gross == null) {
        return { name: line.name || "…", quantity: quantity ?? 0, unitNet: null, tax: null, amount: null }
      }
      const discount = line.name.trim().toLocaleLowerCase("de-DE") === "versand" ? 0 : line.discount
      return lineFromGross(line.name.trim(), quantity, gross, discount)
    }),
  }
}

type ExtraLine = {
  id: string
  name: string
  quantity: string
  price: string
}

function extraQuantity(value: string) {
  const quantity = Number(value.trim().replace(",", "."))
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 9999) return null
  return quantity
}

function draftInvoice(
  draft: InvoiceDraft,
  prices: Record<string, string>,
  discountPercent: number,
  customerName: string,
  extras: Array<{ name: string; quantity: number; gross: number }>,
): Invoice {
  const priced = draft.lines.map((line) => {
    const gross = parseGross(prices[line.key] ?? "")
    if (gross == null) {
      return { key: line.key, line: { name: line.name, quantity: line.quantity, unitNet: null, tax: null, amount: null } }
    }
    return { key: line.key, line: invoiceLineFromDraft(line, gross, discountPercent) }
  })
  const added = extras.map((extra) =>
    invoiceLineFromDraft({ key: "extra", name: extra.name, quantity: extra.quantity }, extra.gross, discountPercent),
  )
  const versandAt = priced.findIndex((item) => item.key === "versand")
  const lines = priced.map((item) => item.line)
  if (versandAt === -1) lines.push(...added)
  else lines.splice(versandAt, 0, ...added)
  return {
    id: "draft",
    number: "Entwurf",
    issuedOn: draft.issuedOn,
    dueOn: draft.dueOn,
    periodFrom: draft.periodFrom,
    periodTo: draft.periodTo,
    periodLabel: draft.periodLabel,
    customerName: customerName.trim() || draft.customerName,
    customerLines: draft.customerLines,
    lines,
    comment: "",
    source: "subscription",
    taxMode: "included",
    segment: draft.segment,
  }
}

const INVOICE_WORK_KEY = "rechnung-draft"

type InvoiceWork = {
  segment: "b2c" | "b2b"
  clientKey: string
  from: string
  to: string
  draft: InvoiceDraft | null
  discount: string
  prices: Record<string, string>
  customerName: string
  extras: ExtraLine[]
  editing: InvoiceEdit | null
  selected: string
}

function readInvoiceWork(): InvoiceWork | null {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(INVOICE_WORK_KEY) ?? "")
    if (!parsed || typeof parsed !== "object") return null
    const work = parsed as Partial<InvoiceWork>
    if (work.segment !== "b2c" && work.segment !== "b2b") return null
    if (typeof work.clientKey !== "string" || typeof work.from !== "string" || typeof work.to !== "string") return null
    if (typeof work.discount !== "string" || typeof work.customerName !== "string" || typeof work.selected !== "string") return null
    if (!work.prices || typeof work.prices !== "object" || Array.isArray(work.prices)) return null
    if (!Array.isArray(work.extras)) return null
    if (work.draft != null && !isStoredDraft(work.draft)) return null
    if (work.editing != null && !isStoredEdit(work.editing)) return null
    const prices: Record<string, string> = {}
    for (const [key, value] of Object.entries(work.prices)) {
      if (typeof value === "string") prices[key] = value
    }
    return {
      segment: work.segment,
      clientKey: work.clientKey,
      from: work.from,
      to: work.to,
      draft: work.draft ?? null,
      discount: work.discount,
      prices,
      customerName: work.customerName,
      extras: work.extras.filter(isStoredExtra),
      editing: work.editing ?? null,
      selected: work.selected,
    }
  } catch {
    return null
  }
}

function writeInvoiceWork(work: InvoiceWork) {
  localStorage.setItem(INVOICE_WORK_KEY, JSON.stringify(work))
}

function isStoredDraft(value: unknown): value is InvoiceDraft {
  if (!value || typeof value !== "object") return false
  const draft = value as Partial<InvoiceDraft>
  if (typeof draft.clientKey !== "string" || typeof draft.customerName !== "string") return false
  if (draft.segment !== "b2c" && draft.segment !== "b2b") return false
  if (typeof draft.issuedOn !== "string" || typeof draft.dueOn !== "string" || typeof draft.periodLabel !== "string") return false
  if (!Array.isArray(draft.customerLines) || !Array.isArray(draft.warnings) || !Array.isArray(draft.lines)) return false
  return draft.lines.every((line) => {
    if (!line || typeof line !== "object") return false
    const item = line as Partial<InvoiceDraft["lines"][number]>
    return typeof item.key === "string" && typeof item.name === "string" && typeof item.quantity === "number"
  })
}

function isStoredExtra(value: unknown): value is ExtraLine {
  if (!value || typeof value !== "object") return false
  const line = value as Partial<ExtraLine>
  return typeof line.id === "string" && typeof line.name === "string" && typeof line.quantity === "string" && typeof line.price === "string"
}

function isStoredEdit(value: unknown): value is InvoiceEdit {
  if (!value || typeof value !== "object") return false
  const edit = value as Partial<InvoiceEdit>
  return typeof edit.id === "string" && typeof edit.name === "string" && Array.isArray(edit.lines)
}
