import type { Metadata } from "next"
import { Suspense } from "react"

import { ClientMonthSearch } from "@/components/client-month-search"
import { EveningOrderForm } from "@/components/evening-order-form"
import { MossOrderCard } from "@/components/moss-order-card"
import { SubscriberBoard } from "@/components/subscriber-board"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { blockedOrderDays, closureRows, readClosureStore, subscriberClosedOn, subscriberUsesMoss } from "@/lib/bakery-closures"
import { listB2bPortals } from "@/lib/b2b-portals"
import { addDays, formatDeliveryDay, todayInBerlin } from "@/lib/delivery-date"
import { eveningOrderKey, listEveningOrderRecords, listEveningOrders } from "@/lib/evening-orders"
import { mossDeliveriesOrderedOn } from "@/lib/moss-orders"
import {
  diffOrderLines,
  formatOrderClock,
  LANDHAUS_SUBSCRIBER_ID,
  orderChangeIsLate,
  splitPrintedOrder,
} from "@/lib/order-changes"
import { normalizeArticle } from "@/lib/product-article"
import { listProducts } from "@/lib/products"
import { customerOrigin } from "@/lib/public-origin"
import { listSubscribers } from "@/lib/subscribers"
import { dayIsPaused, pauseWindow } from "@/lib/subscription-pause"
import type { Subscriber } from "@/lib/subscriber-types"

export const metadata: Metadata = {
  title: "Абонементы",
}

export default function SubscriptionsPage() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Абонементы</h1>
        <p className="text-sm text-muted-foreground">
          Клиенты с постоянной доставкой. Карточку можно изменить, убрать в архив или удалить.
        </p>
      </div>
      <Suspense fallback={<ListFallback />}>
        <SubscriberWorkspace />
      </Suspense>
    </div>
  )
}

async function SubscriberWorkspace() {
  let error: string | null = null
  let subscribers: Awaited<ReturnType<typeof listSubscribers>> = []

  try {
    subscribers = await listSubscribers()
  } catch (caught) {
    error = caught instanceof Error ? caught.message : "Не удалось прочитать абонементы"
  }

  if (error) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Клиенты</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-destructive">{error}</p>
        </CardContent>
      </Card>
    )
  }

  const [catalog, eveningOrders, closures] = await Promise.all([
    listProducts(),
    listEveningOrders(),
    readClosureStore(),
  ])
  const bakeryOrder = ["Heidbüchel", "Moss", "Kockartz"]
  const products = catalog
    .filter(
      (product) =>
        bakeryOrder.includes(product.vendor) && product.status === "active" && product.sku.trim(),
    )
    .map((product) => ({
      id: product.id,
      sku: normalizeArticle(product.sku),
      name: product.name,
      label: `${normalizeArticle(product.sku)} ${product.name} · ${product.vendor}`,
      vendor: product.vendor,
    }))
    .sort((left, right) => {
      const bakery = bakeryOrder.indexOf(left.vendor) - bakeryOrder.indexOf(right.vendor)
      const leftNumber = Number(left.sku.slice(1))
      const rightNumber = Number(right.sku.slice(1))
      return bakery || leftNumber - rightNumber || left.name.localeCompare(right.name, "de")
    })

  const today = todayInBerlin()
  const mossDays = mossDeliveriesOrderedOn(today)
  const mossClients = subscribers.filter(subscriberUsesMoss)

  const month = monthSpan(today)
  const monthClients = subscribers.map((subscriber) => ({
    id: subscriber.id,
    name: subscriber.name,
    email: subscriber.email,
    address: subscriber.address,
    archived: Boolean(subscriber.archivedAt),
    orders: monthOrders(subscriber, month, eveningOrders, closures),
  }))

  return (
    <div className="flex flex-col gap-6">
      <ClientMonthSearch
        clients={monthClients}
        products={products}
        monthLabel={month.label}
      />
      <MossOrderCard
        summary={mossSummary(today, mossDays)}
        days={mossDays.map((day) => ({
          day,
          label: formatDeliveryDay(day),
          clients: mossClients.flatMap((subscriber) => {
            if (!subscriber.deliveryDates.includes(day) || subscriberClosedOn(subscriber, day, closures) || dayIsPaused(subscriber.pauses, day)) return []
            const evening = eveningOrders.get(eveningOrderKey(subscriber.id, day))
            const lines = evening && evening.length > 0 ? evening : subscriber.products
            if (lines.length === 0) return []
            return [
              {
                id: subscriber.id,
                name: subscriber.name,
                changed: Boolean(evening && evening.length > 0),
                lines: lines.map((line) => `${line.name}${line.article ? ` ${line.article}` : ""} × ${line.quantity}`).join(", "),
              },
            ]
          }),
        }))}
      />
      <PortalLinks subscribers={subscribers} />
      <LandhausAdditions />
      <HotelChanges subscribers={subscribers} />
      <EveningOrderForm
        clients={subscribers
          .filter((subscriber) => !subscriber.archivedAt)
          .map((subscriber) => ({
            id: subscriber.id,
            name: subscriber.name,
            segment: subscriber.segment,
          }))}
        products={products}
        day={addDays(today, 1)}
        saved={Object.fromEntries(eveningOrders)}
        mossIds={mossClients.map((subscriber) => subscriber.id)}
      />
      <SubscriberBoard
        subscribers={subscribers}
        closures={closureRows(closures)}
        blocked={blockedOrderDays(closures)}
        pauseMin={pauseWindow(today).min}
        pauseMax={pauseWindow(today).max}
      />
    </div>
  )
}

const MONTH_NAMES = [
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

function monthSpan(today: string) {
  const year = Number(today.slice(0, 4))
  const month = Number(today.slice(5, 7))
  const start = `${today.slice(0, 7)}-01`
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const end = `${today.slice(0, 7)}-${String(last).padStart(2, "0")}`
  return {
    start,
    end,
    label: `${MONTH_NAMES[month - 1] ?? today.slice(0, 7)} ${year}`,
  }
}

function monthOrders(
  subscriber: Subscriber,
  month: { start: string; end: string },
  eveningOrders: Map<string, Subscriber["products"]>,
  closures: Awaited<ReturnType<typeof readClosureStore>>,
) {
  const days = new Set(
    subscriber.deliveryDates.filter(
      (day) => day >= month.start && day <= month.end && !subscriberClosedOn(subscriber, day, closures) && !dayIsPaused(subscriber.pauses, day),
    ),
  )
  for (const [key, lines] of eveningOrders) {
    const splitAt = key.lastIndexOf("|")
    const id = key.slice(0, splitAt)
    const day = key.slice(splitAt + 1)
    if (id === subscriber.id && day >= month.start && day <= month.end && lines.length > 0 && !dayIsPaused(subscriber.pauses, day)) days.add(day)
  }
  return [...days].sort().map((day) => {
    const evening = eveningOrders.get(eveningOrderKey(subscriber.id, day))
    const changed = Boolean(evening && evening.length > 0)
    return {
      day,
      label: formatDeliveryDay(day),
      lines: changed ? evening ?? [] : subscriber.products,
      changed,
    }
  })
}

function mossSummary(today: string, days: string[]) {
  const weekday = new Date(`${today}T12:00:00Z`).getUTCDay()
  if (weekday === 0 || weekday === 6) {
    return "Сегодня в Moss заказ не отправляем. В субботу и воскресенье заказать нельзя: Moss в субботу не работает и заказ не обрабатывает. В пятницу заказать можно, до 11:45."
  }
  if (days.length > 0) {
    return `Сегодня в Moss отправляем заказ на ${days.map((day) => formatDeliveryDay(day)).join(" и ")}. Клиенты с товарами Moss должны внести заказ до 11:45.`
  }
  return "Сегодня в Moss заказ для B2B не отправляется."
}

async function PortalLinks({ subscribers }: { subscribers: Subscriber[] }) {
  const portals = await listB2bPortals()
  if (portals.length === 0) return null

  const origin = await customerOrigin()
  const byId = new Map(subscribers.map((subscriber) => [subscriber.id, subscriber.name]))
  const links = portals.map((portal) => ({
    name: byId.get(portal.subscriberId) ?? "Клиент",
    bakery: portal.bakery,
    href: `${origin}/order/${portal.token}`,
  }))
  const hasMoss = links.some((link) => link.bakery === "Moss")

  return (
    <Card>
      <CardHeader>
        <CardTitle>Ссылки для заказа</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 text-sm">
        <p className="text-muted-foreground">
          Kockartz: булочки, хлеб, круассаны и фладен, без сетов, до 21:00 накануне. После 17:01 это дозаказ. Вечернее письмо пекарне не уходит, дозаказ остаётся в системе. Счёт отелям выставляется раз в две недели по этим накладным, не по постоянной корзине.
          {hasMoss
            ? " Moss: весь каталог пекарни. Заказ нужно внести до 11:45 в день, когда Moss принимает заказ на эту доставку. В субботу и воскресенье заказать нельзя: Moss в субботу не работает и заказ не обрабатывает. В пятницу заказать можно."
            : ""}
        </p>
        <ul className="flex flex-col gap-2">
          {links.map((link) => (
            <li key={link.href} className="flex flex-col gap-1">
              <span className="font-medium">
                {link.name}
                {link.bakery === "Moss" ? " · Moss" : ""}
              </span>
              <a href={link.href} className="break-all text-primary underline-offset-4 hover:underline">
                {link.href}
              </a>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  )
}

async function LandhausAdditions() {
  const records = await listEveningOrderRecords()
  const today = todayInBerlin()
  const prefix = `${LANDHAUS_SUBSCRIBER_ID}|`
  const days = [...records.entries()]
    .flatMap(([key, record]) => {
      if (!key.startsWith(prefix)) return []
      const day = key.slice(prefix.length)
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day < today) return []
      const { main, additions } = splitPrintedOrder(day, record.versions)
      if (additions.length === 0) return []
      return [{ day, main, additions }]
    })
    .sort((left, right) => left.day.localeCompare(right.day))

  return (
    <Card>
      <CardHeader>
        <CardTitle>Hotel Landhaus · дозаказ</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 text-sm">
        <p className="text-muted-foreground">
          До 21:00 накануне отель может дозаказать на завтра. Ниже основной заказ и отдельно те позиции, которые пришли после 17:00. Утром их нужно вписать в накладную вручную. У водителя они стоят под заголовком Nachbestellung.
        </p>
        {days.length === 0 ? (
          <p>Сейчас дозаказа нет.</p>
        ) : (
          days.map((entry) => (
            <div key={entry.day}>
              <p className="font-medium">{formatDeliveryDay(entry.day)}</p>
              <p className="mt-1">Основной заказ</p>
              <ul>
                {entry.main.length === 0 ? (
                  <li className="text-muted-foreground">До 17:00 заказа не было.</li>
                ) : (
                  entry.main.map((line) => (
                    <li key={line.name}>
                      {line.name} × {line.quantity}
                    </li>
                  ))
                )}
              </ul>
              <p className="mt-2">Дозаказ</p>
              <ul>
                {entry.additions.map((line) => (
                  <li key={line.name}>
                    {line.name} × {line.quantity}
                  </li>
                ))}
              </ul>
            </div>
          ))
        )}
      </CardContent>
    </Card>
  )
}

async function HotelChanges({ subscribers }: { subscribers: Subscriber[] }) {
  const [portals, records] = await Promise.all([listB2bPortals(), listEveningOrderRecords()])
  const names = new Map(subscribers.map((subscriber) => [subscriber.id, subscriber.name]))
  const changes = portals
    .flatMap((portal) => {
      const prefix = `${portal.subscriberId}|`
      return [...records.entries()].flatMap(([key, record]) => {
        if (!key.startsWith(prefix) || record.versions.length < 2) return []
        const day = key.slice(prefix.length)
        return record.versions.slice(1).flatMap((version, index) => {
          const previous = record.versions[index]
          if (!previous || !version.at) return []
          return [
            {
              key: `${key}|${version.at}`,
              name: names.get(portal.subscriberId) ?? "Отель",
              day,
              at: version.at,
              late: orderChangeIsLate(day, version.at),
              rows: diffOrderLines(previous.lines, version.lines),
            },
          ]
        })
      })
    })
    .sort((left, right) => right.at.localeCompare(left.at))

  if (changes.length === 0) return null

  return (
    <Card>
      <CardHeader>
        <CardTitle>Правки отелей</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 text-sm">
        {changes.map((change) => (
          <div key={change.key}>
            <p className="font-medium">
              {change.name} · {change.day}
              {change.late ? " · после 17:00" : ""}
            </p>
            <p className="text-muted-foreground">{formatOrderClock(change.at)}</p>
            <ul className="mt-1">
              {change.rows.map((row) => (
                <li key={row.name}>
                  {row.name}: {row.from} → {row.to}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

function ListFallback() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Клиенты</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-8 w-full" />
      </CardContent>
    </Card>
  )
}
