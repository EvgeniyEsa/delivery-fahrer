"use client"

import { useActionState, useMemo, useState } from "react"

import { saveClientDayOrder } from "@/app/(dashboard)/subscriptions/actions"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"

type ProductOption = {
  id: string
  sku: string
  name: string
  label: string
}

type OrderLine = {
  name: string
  quantity: number
  article: string
}

type MonthOrder = {
  day: string
  label: string
  lines: OrderLine[]
  changed: boolean
}

type ClientMonth = {
  id: string
  name: string
  email: string
  address: string
  archived: boolean
  orders: MonthOrder[]
}

type Row = {
  article: string
  quantity: string
  hint: string
}

export function ClientMonthSearch({
  clients,
  products,
  monthLabel,
}: {
  clients: ClientMonth[]
  products: ProductOption[]
  monthLabel: string
}) {
  const [query, setQuery] = useState("")
  const [pickedId, setPickedId] = useState("")
  const [openDay, setOpenDay] = useState("")
  const needle = query.trim().toLocaleLowerCase("ru")
  const matches = useMemo(() => {
    if (needle.length < 2) return []
    return clients.filter((client) => {
      const name = client.name.toLocaleLowerCase("ru")
      const email = client.email.toLocaleLowerCase("ru")
      return name.includes(needle) || email.includes(needle)
    })
  }, [clients, needle])
  const chosen = matches.length === 1 ? matches[0] : matches.find((client) => client.id === pickedId) ?? null

  return (
    <Card>
      <CardHeader>
        <CardTitle>Поиск клиента</CardTitle>
        <CardDescription>
          Имя или почта открывает заказы за {monthLabel}. Нажмите дату, чтобы поправить состав этого дня.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <Input
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setPickedId("")
            setOpenDay("")
          }}
          placeholder="Имя или e-mail"
          aria-label="Имя или почта клиента"
          autoComplete="off"
        />
        {needle.length >= 2 && matches.length === 0 ? (
          <p className="text-sm text-muted-foreground">Такого клиента нет.</p>
        ) : null}
        {matches.length > 1 ? (
          <ul className="flex flex-col gap-1">
            {matches.slice(0, 12).map((client) => (
              <li key={client.id}>
                <button
                  type="button"
                  className="w-full rounded-md px-3 py-2 text-left text-sm hover:bg-muted"
                  onClick={() => {
                    setPickedId(client.id)
                    setOpenDay("")
                  }}
                >
                  <span className="font-medium">{client.name}</span>
                  {client.archived ? <span className="text-muted-foreground"> · архив</span> : null}
                  <span className="block text-muted-foreground">
                    {client.email || "почты нет"}
                    {client.address ? ` · ${client.address}` : ""}
                  </span>
                </button>
              </li>
            ))}
            {matches.length > 12 ? (
              <li className="px-3 text-sm text-muted-foreground">Ещё {matches.length - 12}. Уточните имя или почту.</li>
            ) : null}
          </ul>
        ) : null}
        {chosen ? (
          <div className="flex flex-col gap-2">
            <p className="text-sm font-medium">
              {chosen.name}
              {chosen.email ? <span className="font-normal text-muted-foreground"> · {chosen.email}</span> : null}
            </p>
            {chosen.orders.length === 0 ? (
              <p className="text-sm text-muted-foreground">В {monthLabel} дат доставки нет.</p>
            ) : (
              chosen.orders.map((order) => {
                const open = openDay === order.day
                return (
                  <div key={order.day} className="rounded-lg ring-1 ring-foreground/10">
                    <button
                      type="button"
                      className="flex w-full flex-col gap-1 px-3 py-2 text-left text-sm"
                      aria-expanded={open}
                      onClick={() => setOpenDay(open ? "" : order.day)}
                    >
                      <span className="font-medium">{order.label}</span>
                      <span className="text-muted-foreground">
                        {order.lines.length === 0
                          ? "Состав не указан"
                          : order.lines
                              .map((line) => `${line.name}${line.article ? ` ${line.article}` : ""} × ${line.quantity}`)
                              .join(", ")}
                      </span>
                    </button>
                    {open ? (
                      <DayEditor
                        key={`${chosen.id}|${order.day}`}
                        subscriberId={chosen.id}
                        day={order.day}
                        lines={order.lines}
                        products={products}
                      />
                    ) : null}
                  </div>
                )
              })
            )}
          </div>
        ) : null}
      </CardContent>
    </Card>
  )
}

function DayEditor({
  subscriberId,
  day,
  lines,
  products,
}: {
  subscriberId: string
  day: string
  lines: OrderLine[]
  products: ProductOption[]
}) {
  const [state, action, pending] = useActionState(saveClientDayOrder, null)
  const [rows, setRows] = useState<Row[]>(() => initialRows(lines, products))

  return (
    <form action={action} className="flex flex-col gap-3 border-t px-3 py-3">
      <input type="hidden" name="subscriberId" value={subscriberId} />
      <input type="hidden" name="day" value={day} />
      <input
        type="hidden"
        name="lines"
        value={JSON.stringify(rows.map((row) => ({ article: row.article, quantity: row.quantity })))}
      />
      {rows.map((row, index) => (
        <div key={index} className="flex flex-col gap-1">
          <div className="grid grid-cols-[1fr_6rem_auto] gap-2">
            <select
              className="h-9 rounded-md border bg-background px-2 text-sm"
              value={row.article}
              aria-label="Товар"
              onChange={(event) =>
                setRows((current) =>
                  current.map((item, itemIndex) =>
                    itemIndex === index ? { ...item, article: event.target.value, hint: "" } : item,
                  ),
                )
              }
            >
              <option value="">Товар</option>
              {products.map((product) => (
                <option key={product.id} value={product.id}>
                  {product.label}
                </option>
              ))}
            </select>
            <Input
              inputMode="numeric"
              value={row.quantity}
              aria-label="Количество"
              onChange={(event) =>
                setRows((current) =>
                  current.map((item, itemIndex) =>
                    itemIndex === index ? { ...item, quantity: event.target.value } : item,
                  ),
                )
              }
            />
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                setRows((current) => (current.length === 1 ? current : current.filter((_, itemIndex) => itemIndex !== index)))
              }
            >
              Убрать
            </Button>
          </div>
          {row.hint ? <p className="text-xs text-muted-foreground">Было: {row.hint}. Выберите товар из списка.</p> : null}
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" onClick={() => setRows((current) => [...current, { article: "", quantity: "1", hint: "" }])}>
          Добавить позицию
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Сохраняю…" : "Сохранить заказ"}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">Сохранение меняет только это утро. Карточка абонемента остаётся прежней.</p>
      {state?.ok === false ? <p className="text-sm text-destructive">{state.error}</p> : null}
      {state?.ok === true ? <p className="text-sm text-muted-foreground">Заказ сохранён.</p> : null}
    </form>
  )
}

function initialRows(lines: OrderLine[], products: ProductOption[]): Row[] {
  if (lines.length === 0) return [{ article: "", quantity: "1", hint: "" }]
  return lines.map((line) => {
    const article = productIdFor(products, line)
    return {
      article,
      quantity: String(line.quantity),
      hint: article ? "" : `${line.name}${line.article ? ` ${line.article}` : ""} × ${line.quantity}`,
    }
  })
}

function productIdFor(products: ProductOption[], line: OrderLine) {
  const article = line.article.trim().toUpperCase()
  const named = products.find((product) => product.sku.toUpperCase() === article && product.name === line.name)
  return (named ?? products.find((product) => product.sku.toUpperCase() === article))?.id ?? ""
}
