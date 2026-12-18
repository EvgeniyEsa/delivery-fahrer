"use client"

import { useEffect, useState, useTransition } from "react"
import { Loader2 } from "lucide-react"

import { changeDeliveryDate, orderLines, setOrderDeliveryMode, setOrderEmail, type OrderLine } from "@/app/(dashboard)/orders/actions"
import { DeliveryDatePicker } from "@/components/delivery-date-picker"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import type { ClosureDay } from "@/lib/closure-mark"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { formatDeliveredAt } from "@/lib/delivery-date"
import type { Order, OrderStatus } from "@/lib/mock-orders"

const statusLabels: Record<
  OrderStatus,
  { label: string; variant: "default" | "secondary" | "outline" }
> = {
  pending: { label: "Ожидает", variant: "outline" },
  in_transit: { label: "В пути", variant: "default" },
  delivered: { label: "Доставлен", variant: "secondary" },
}

export function OrdersTable({
  orders,
  closures = [],
  blocked = [],
  postalIds = [],
  cancelledIds = [],
}: {
  orders: Order[]
  closures?: ClosureDay[]
  blocked?: string[]
  postalIds?: string[]
  cancelledIds?: string[]
}) {
  const [pendingId, setPendingId] = useState<string | null>(null)
  const [postal, setPostal] = useState(() => new Set(postalIds))
  const [cancelled, setCancelled] = useState(() => new Set(cancelledIds))
  const [dates, setDates] = useState<Record<string, string>>({})
  const [emails, setEmails] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState("")
  const [openOrder, setOpenOrder] = useState<Order | null>(null)
  const [lines, setLines] = useState<OrderLine[]>([])
  const [linesPending, setLinesPending] = useState(false)
  const [, startTransition] = useTransition()
  const openId = openOrder?.shopifyOrderId ?? ""

  useEffect(() => {
    if (!openId) {
      setLines([])
      return
    }
    let cancelled = false
    setLinesPending(true)
    void orderLines(openId)
      .then((items) => {
        if (cancelled) return
        setLines(items)
        setLinesPending(false)
      })
      .catch(() => {
        if (cancelled) return
        setLines([])
        setLinesPending(false)
      })
    return () => {
      cancelled = true
    }
  }, [openId])

  function setMode(order: Order, mode: "car" | "mail" | "cancel") {
    const wasMail = postal.has(order.id)
    const wasCancelled = cancelled.has(order.id)
    if (mode === "car" && !wasMail && !wasCancelled) return
    if (mode === "mail" && wasMail && !wasCancelled) return
    if (mode === "cancel" && wasCancelled) return
    if (
      mode === "cancel" &&
      !window.confirm("Отменить заказ? Он останется в списке заказов и не войдёт ни в одну доставку.")
    ) {
      return
    }
    setPostal((current) => {
      const next = new Set(current)
      if (mode === "mail") next.add(order.id)
      else next.delete(order.id)
      return next
    })
    setCancelled((current) => {
      const next = new Set(current)
      if (mode === "cancel") next.add(order.id)
      else next.delete(order.id)
      return next
    })
    setError(null)
    setPendingId(order.id)
    startTransition(async () => {
      const result = await setOrderDeliveryMode(order.id, order.shopifyOrderId, mode)
      setPendingId(null)
      if (!result.ok) {
        setPostal((current) => {
          const next = new Set(current)
          if (wasMail) next.add(order.id)
          else next.delete(order.id)
          return next
        })
        setCancelled((current) => {
          const next = new Set(current)
          if (wasCancelled) next.add(order.id)
          else next.delete(order.id)
          return next
        })
        setError(result.error)
      }
    })
  }

  function saveEmail(order: Order, raw: string) {
    const email = raw.trim().toLowerCase()
    const current = (emails[order.id] ?? order.email ?? "").trim().toLowerCase()
    if (email === current) return
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError("Укажите почту целиком, с @ и доменом.")
      return
    }
    if (!order.shopifyOrderId) {
      setError("У заказа нет номера Shopify")
      return
    }
    setEmails((currentEmails) => ({ ...currentEmails, [order.id]: email }))
    setError(null)
    setPendingId(order.id)
    startTransition(async () => {
      const result = await setOrderEmail(order.id, email)
      setPendingId(null)
      if (!result.ok) {
        setEmails((currentEmails) => {
          const next = { ...currentEmails }
          delete next[order.id]
          return next
        })
        setError(result.error)
      }
    })
  }

  function saveDate(order: Order, deliveryDate: string) {
    if (!order.shopifyOrderId || !deliveryDate) return
    setDates((current) => ({ ...current, [order.id]: deliveryDate }))
    setError(null)
    setPendingId(order.id)
    startTransition(async () => {
      const result = await changeDeliveryDate(order.id, deliveryDate)
      setPendingId(null)
      if (!result.ok) {
        setDates((current) => {
          const next = { ...current }
          delete next[order.id]
          return next
        })
        setError(result.error)
      }
    })
  }

  const needle = query.trim().toLocaleLowerCase("ru")
  const visible = needle
    ? orders.filter((order) =>
        `${order.customer} ${order.number} ${order.address} ${emails[order.id] ?? order.email ?? ""}`
          .toLocaleLowerCase("ru")
          .includes(needle),
      )
    : orders

  return (
    <div className="flex flex-col gap-3">
      {error ? <p className="px-4 text-sm text-destructive">{error}</p> : null}
      <div className="px-4">
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Имя, номер или почта"
          aria-label="Найти клиента"
        />
      </div>
      <Table className="summary-zebra">
        <TableHeader>
          <TableRow>
            <TableHead className="pl-4">Заказ</TableHead>
            <TableHead>Имя</TableHead>
            <TableHead>Адрес</TableHead>
            <TableHead>Комментарий</TableHead>
            <TableHead>Дата</TableHead>
            <TableHead className="pr-4">Статус</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {orders.length === 0 ? (
            <TableRow>
              <TableCell
                colSpan={6}
                className="h-24 text-center text-muted-foreground"
              >
                Заказов нет
              </TableCell>
            </TableRow>
          ) : visible.length === 0 ? (
            <TableRow>
              <TableCell
                colSpan={6}
                className="h-24 text-center text-muted-foreground"
              >
                Такого клиента нет
              </TableCell>
            </TableRow>
          ) : (
            visible.map((order) => {
              const mailed = postal.has(order.id)
              const dropped = cancelled.has(order.id)
              const status = dropped
                ? { label: "Отменён", variant: "destructive" as const }
                : mailed
                  ? { label: "Почтой", variant: "secondary" as const }
                  : statusLabels[order.status]
              const date = dates[order.id] ?? order.deliveryDate ?? ""

              return (
                <TableRow key={order.id} className="cursor-pointer" onClick={() => setOpenOrder(order)}>
                  <TableCell className="pl-4 font-medium">{order.number}</TableCell>
                  <TableCell>
                    <span className="block">{order.customer}</span>
                    {order.phone ? (
                      <span className="text-xs text-muted-foreground">
                        {order.phone}
                      </span>
                    ) : null}
                  </TableCell>
                  <TableCell className="max-w-64 whitespace-normal">
                    {order.address}
                  </TableCell>
                  <TableCell className="max-w-56 whitespace-pre-wrap text-muted-foreground">
                    {order.comment || "—"}
                  </TableCell>
                  <TableCell onClick={(event) => event.stopPropagation()}>
                    <span className="flex items-center gap-2">
                      <DeliveryDatePicker
                        value={date}
                        orderNumber={order.number}
                        closures={closures}
                        blocked={blocked}
                        disabled={!order.shopifyOrderId || pendingId === order.id}
                        onSelect={(deliveryDate) => saveDate(order, deliveryDate)}
                      />
                      {pendingId === order.id ? (
                        <Loader2 className="size-4 animate-spin" />
                      ) : null}
                    </span>
                  </TableCell>
                  <TableCell className="pr-4">
                    <Badge variant={status.variant}>{status.label}</Badge>
                    {order.deliveredAt ? (
                      <span className="mt-1 block text-xs text-muted-foreground">
                        {formatDeliveredAt(order.deliveredAt)}
                      </span>
                    ) : null}
                  </TableCell>
                </TableRow>
              )
            })
          )}
        </TableBody>
      </Table>
      <Sheet open={openOrder !== null} onOpenChange={(open) => { if (!open) setOpenOrder(null) }}>
        <SheetContent className="w-full sm:max-w-md">
          {openOrder ? (
            <OrderSheet
              order={openOrder}
              date={dates[openOrder.id] ?? openOrder.deliveryDate ?? ""}
              email={emails[openOrder.id] ?? openOrder.email ?? ""}
              error={error}
              mailed={postal.has(openOrder.id)}
              cancelled={cancelled.has(openOrder.id)}
              pending={pendingId === openOrder.id}
              lines={lines}
              linesPending={linesPending}
              closures={closures}
              blocked={blocked}
              onDate={(deliveryDate) => saveDate(openOrder, deliveryDate)}
              onEmail={(value) => saveEmail(openOrder, value)}
              onMode={(mode) => setMode(openOrder, mode)}
            />
          ) : null}
        </SheetContent>
      </Sheet>
    </div>
  )
}

function OrderSheet({
  order,
  date,
  email,
  error,
  mailed,
  cancelled,
  pending,
  lines,
  linesPending,
  closures,
  blocked,
  onDate,
  onEmail,
  onMode,
}: {
  order: Order
  date: string
  email: string
  error: string | null
  mailed: boolean
  cancelled: boolean
  pending: boolean
  lines: OrderLine[]
  linesPending: boolean
  closures: ClosureDay[]
  blocked: string[]
  onDate: (deliveryDate: string) => void
  onEmail: (email: string) => void
  onMode: (mode: "car" | "mail" | "cancel") => void
}) {
  return (
    <>
      <SheetHeader>
        <SheetTitle>
          {order.number} · {order.customer}
        </SheetTitle>
      </SheetHeader>
      <div className="flex flex-col gap-5 overflow-y-auto px-4 pb-6">
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        <section className="flex flex-col gap-1">
          <h2 className="text-xs font-medium text-muted-foreground">Адрес</h2>
          <p>{order.address}</p>
        </section>
        <section className="flex flex-col gap-2">
          <h2 className="text-xs font-medium text-muted-foreground">E-mail</h2>
          <OrderEmailField value={email} disabled={pending || !order.shopifyOrderId} onSave={onEmail} />
        </section>
        <section className="flex flex-col gap-2">
          <h2 className="text-xs font-medium text-muted-foreground">Дата доставки</h2>
          <span className="flex items-center gap-2">
            <DeliveryDatePicker
              value={date}
              orderNumber={order.number}
              closures={closures}
              blocked={blocked}
              disabled={!order.shopifyOrderId || pending}
              onSelect={onDate}
            />
            {pending ? <Loader2 className="size-4 animate-spin" /> : null}
          </span>
        </section>
        <section className="flex flex-col gap-2">
          <h2 className="text-xs font-medium text-muted-foreground">Товары</h2>
          {linesPending ? (
            <p className="text-muted-foreground">Загружаем состав…</p>
          ) : lines.length === 0 ? (
            <p className="text-muted-foreground">Состав заказа не найден.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {lines.map((line) => (
                <li key={`${line.sku}-${line.name}`} className="flex items-center justify-between gap-3">
                  <span className="flex min-w-0 items-center gap-3">
                    {line.image ? (
                      <img
                        src={line.image}
                        alt=""
                        className="size-12 shrink-0 rounded-md object-cover"
                      />
                    ) : null}
                    <span className="min-w-0">
                      {line.name}
                      {line.sku ? <span className="text-muted-foreground"> {line.sku}</span> : null}
                    </span>
                  </span>
                  <span className="shrink-0 tabular-nums">× {line.quantity}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="flex flex-col gap-2">
          <h2 className="text-xs font-medium text-muted-foreground">Статус</h2>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant={!mailed && !cancelled ? "default" : "outline"} disabled={pending} onClick={() => onMode("car")}>
              Машиной
            </Button>
            <Button type="button" variant={mailed && !cancelled ? "default" : "outline"} disabled={pending} onClick={() => onMode("mail")}>
              Почтой
            </Button>
            <Button type="button" variant={cancelled ? "destructive" : "outline"} disabled={pending} onClick={() => onMode("cancel")}>
              Отменить заказ
            </Button>
          </div>
          {cancelled ? (
            <p className="text-sm text-muted-foreground">
              В списке заказов остаётся. В доставки, маршрут и подсчёт не входит. «Машиной» или «Почтой» вернёт его обратно.
            </p>
          ) : null}
        </section>
      </div>
    </>
  )
}

function OrderEmailField({
  value,
  disabled,
  onSave,
}: {
  value: string
  disabled: boolean
  onSave: (email: string) => void
}) {
  const [text, setText] = useState(value)
  const [hint, setHint] = useState("")

  useEffect(() => {
    setText(value)
  }, [value])

  function commit() {
    const email = text.trim().toLowerCase()
    if (email === value.trim().toLowerCase()) {
      setHint("")
      return
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setHint("Укажите почту целиком, с @ и доменом.")
      return
    }
    setHint("")
    onSave(text)
  }

  return (
    <>
      <Input
      type="email"
      inputMode="email"
      autoComplete="off"
      value={text}
      disabled={disabled}
      placeholder="name@example.de"
      aria-label="E-mail"
      aria-invalid={hint ? true : undefined}
      onChange={(event) => {
        setText(event.target.value)
        if (hint) setHint("")
      }}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key !== "Enter") return
        event.preventDefault()
        event.currentTarget.blur()
      }}
      />
      {hint ? <p className="text-sm text-destructive">{hint}</p> : null}
    </>
  )
}
