import type { Metadata } from "next"
import { connection } from "next/server"
import { Suspense } from "react"

import { removeB2cAccess, removeB2cFromAbo, saveB2cAccess } from "@/app/(dashboard)/b2c-access/actions"
import { B2bPasswordBoard, type B2bAccessClient } from "@/components/b2b-password-board"
import { OfficeClientWorkspace } from "@/components/office-client-workspace"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { aboTokenFor } from "@/lib/abo-cabinet"
import { portalDeadlineHour } from "@/lib/portal-deadline"
import { listB2bPasswords } from "@/lib/b2b-passwords"
import { bakeryFromStore, readCabinetBakeries } from "@/lib/cabinet-bakery"
import { guideFromStore, readCabinetGuides } from "@/lib/cabinet-guide"
import { customerOrigin } from "@/lib/public-origin"
import { HUBSPOT_CONTACTS } from "@/lib/hubspot-contacts"
import { isImportedShopifyClient } from "@/lib/shopify-clients"
import { listSubscribers } from "@/lib/subscribers"
import type { Subscriber } from "@/lib/subscriber-types"

export const metadata: Metadata = {
  title: "Кабинеты B2C",
}

export default function B2cAccessPage() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Кабинеты B2C</h1>
        <p className="text-sm text-muted-foreground">
          Один человек и один адрес — один кабинет. Разные дни с разным составом остаются внутри него. Пока пароль не задан, ссылка открывается без входа. Рабочие кабинеты подкрашены и стоят сверху: новый всегда первый, предыдущие сдвигаются вниз.
        </p>
      </div>
      <Suspense fallback={<BoardFallback />}>
        <AccessBoard />
      </Suspense>
      <Suspense fallback={<BoardFallback />}>
        <OfficeClientWorkspace segment="b2c" />
      </Suspense>
    </div>
  )
}

async function AccessBoard() {
  await connection()
  const [subscribers, passwords, bakeries, guides] = await Promise.all([
    listSubscribers(),
    listB2bPasswords(),
    readCabinetBakeries(),
    readCabinetGuides(),
  ])
  const origin = await customerOrigin()
  const rows = cabinetRows(
    subscribers.filter(
      (subscriber) =>
        subscriber.segment === "b2c" &&
        !subscriber.archivedAt &&
        !isImportedShopifyClient(subscriber),
    ),
    passwords,
    bakeries,
    guides,
    origin,
  )
  const directory = [
    ...rows,
    ...cabinetRows(
      subscribers.filter(
        (subscriber) =>
          subscriber.segment !== "b2c" ||
          Boolean(subscriber.archivedAt) ||
          isImportedShopifyClient(subscriber),
      ),
      passwords,
      bakeries,
      guides,
      origin,
      (group) =>
        [
          group.some((client) => client.segment === "b2b") ? "B2B" : "",
          group.some((client) => isImportedShopifyClient(client)) ? "Shopify" : "",
          group.some((client) => client.archivedAt) ? "архив" : "",
        ]
          .filter(Boolean)
          .join(" · "),
    ),
    ...HUBSPOT_CONTACTS.map((contact, index) => ({
      id: `hubspot-${index}`,
      name: contact.name,
      address: "",
      login: contact.email,
      password: "",
      hasPassword: false,
      href: "",
      lookupOnly: true,
      note: "HubSpot",
    })),
  ]

  if (rows.length === 0) {
    return <p className="text-sm text-muted-foreground">Активных абонентов B2C нет.</p>
  }

  return (
    <B2bPasswordBoard
      clients={rows}
      directory={directory}
      saveAccess={saveB2cAccess}
      removeAccess={removeB2cAccess}
      removeFromAbo={removeB2cFromAbo}
    />
  )
}

function cabinetRows(
  clients: Subscriber[],
  passwords: Awaited<ReturnType<typeof listB2bPasswords>>,
  bakeries: Awaited<ReturnType<typeof readCabinetBakeries>>,
  guides: Awaited<ReturnType<typeof readCabinetGuides>>,
  origin: string,
  noteFor: (group: Subscriber[]) => string = () => "",
) {
  const groups = new Map<string, Subscriber[]>()
  for (const client of clients) {
    const key = `${client.name.trim().toLocaleLowerCase("ru")}\n${client.address.trim().toLocaleLowerCase("ru")}`
    const group = groups.get(key) ?? []
    group.push(client)
    groups.set(key, group)
  }
  return [...groups.values()]
    .map((group) => {
      const canonical = [...group].sort((left, right) => {
        const leftPassword = passwords[left.id] ? 0 : 1
        const rightPassword = passwords[right.id] ? 0 : 1
        if (leftPassword !== rightPassword) return leftPassword - rightPassword
        return (left.createdAt ?? "").localeCompare(right.createdAt ?? "") || left.id.localeCompare(right.id)
      })[0]
      if (!canonical) return null
      const access = group.map((client) => passwords[client.id]).find(Boolean)
      const email = canonical.email.trim().toLowerCase()
      const token = aboTokenFor(canonical.id)
      const readyGroup = group.filter((client) => cabinetReady(client, passwords))
      const ready = readyGroup.length > 0
      const stamp = readyGroup.map((client) => cabinetStamp(client, passwords[client.id])).sort().at(-1) ?? ""
      const note = noteFor(group)
      const row: B2bAccessClient & { stamp: string } = {
        id: canonical.id,
        name: canonical.name,
        address: canonical.address,
        login: access?.login || email,
        password: access?.password ?? "",
        hasPassword: Boolean(access),
        href: token ? `${origin}/abo/${token}` : "",
        guide: guideFromStore(guides, group.map((client) => client.id), b2cGuide(canonical.id)),
        bakery: bakeryFromStore(bakeries, group.map((client) => client.id)),
        ready,
        stamp,
        ...(note ? { note } : {}),
      }
      return row
    })
    .filter((row) => row !== null)
    .sort((left, right) => {
      if (left.ready !== right.ready) return left.ready ? -1 : 1
      if (left.ready && left.stamp !== right.stamp) return left.stamp < right.stamp ? 1 : -1
      return left.name.localeCompare(right.name, "ru") || left.address.localeCompare(right.address, "ru")
    })
}

function b2cGuide(subscriberId: string) {
  const hour = portalDeadlineHour(subscriberId)
  const bakery =
    "Wählen Sie eine Bäckerei. Es erscheinen nur deren Waren. Zwei oder drei Bäckereien kosten die Lieferung zwei- oder dreimal."
  if (hour == null) return bakery
  const clock = `${String(hour).padStart(2, "0")}:00`
  return `${bakery} Sie können die Bestellung bis ${clock} Uhr am Tag vor der Lieferung aufgeben oder ändern.`
}

function cabinetReady(
  client: {
    id: string
    openedAt: string | null
    createdAt: string | null
    products: unknown[]
    deliveryDates: unknown[]
  },
  passwords: Record<string, unknown>,
) {
  return Boolean(
    client.openedAt ||
      passwords[client.id] ||
      client.products.length > 0 ||
      client.deliveryDates.length > 0 ||
      client.createdAt,
  )
}

function cabinetStamp(
  client: { openedAt: string | null; createdAt: string | null },
  password?: { createdAt?: string; updatedAt?: string },
) {
  return [client.openedAt, password?.updatedAt, password?.createdAt, client.createdAt]
    .filter((value): value is string => Boolean(value))
    .sort()
    .at(-1) ?? ""
}

function BoardFallback() {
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
