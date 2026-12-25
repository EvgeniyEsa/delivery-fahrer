import type { Metadata } from "next"
import { connection } from "next/server"
import { Suspense } from "react"

import { B2bPasswordBoard } from "@/components/b2b-password-board"
import { OfficeClientWorkspace } from "@/components/office-client-workspace"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { portalBakeryFromCard } from "@/lib/b2b-portal-create"
import { listB2bPortals, portalOrderHint, type PortalBakery } from "@/lib/b2b-portals"
import { addDays, todayInBerlin } from "@/lib/delivery-date"
import { listB2bPasswords } from "@/lib/b2b-passwords"
import { guideFromStore, readCabinetGuides } from "@/lib/cabinet-guide"
import { customerOrigin } from "@/lib/public-origin"
import { listSubscribers } from "@/lib/subscribers"

export const metadata: Metadata = {
  title: "Пароли B2B",
}

export default function B2bAccessPage() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Пароли B2B</h1>
        <p className="text-sm text-muted-foreground">
          Почта или имя и пароль, с которыми клиент входит в заказ. Если страницы заказа ещё нет, выберите пекарню и нажмите «Сохранить». Пока пароль не задан, секретная ссылка открывается как раньше.
        </p>
      </div>
      <Suspense fallback={<BoardFallback />}>
        <AccessBoard />
      </Suspense>
      <Suspense fallback={<BoardFallback />}>
        <OfficeClientWorkspace segment="b2b" />
      </Suspense>
    </div>
  )
}

async function AccessBoard() {
  await connection()
  const [subscribers, passwords, portals, guides] = await Promise.all([
    listSubscribers(),
    listB2bPasswords(),
    listB2bPortals(),
    readCabinetGuides(),
  ])
  const origin = await customerOrigin()
  const pathById = new Map(portals.map((portal) => [portal.subscriberId, `/order/${portal.token}`]))
  const bakeryById = new Map(portals.map((portal) => [portal.subscriberId, portal.bakery]))
  const hintDay = addDays(todayInBerlin(), 1)
  const subscriberById = new Map(subscribers.map((subscriber) => [subscriber.id, subscriber]))
  const nameById = new Map(
    subscribers.map((subscriber) => [subscriber.id, subscriber.name.trim().toLocaleLowerCase("ru")]),
  )
  const pathByName = new Map<string, string>()
  for (const portal of portals) {
    const name = nameById.get(portal.subscriberId)
    if (name && !pathByName.has(name)) pathByName.set(name, `/order/${portal.token}`)
  }
  const cards = subscribers
    .filter((subscriber) => subscriber.segment === "b2b" && !subscriber.archivedAt)
    .map((subscriber) => ({
      id: subscriber.id,
      name: subscriber.name,
      address: subscriber.address,
      email: subscriber.email.trim().toLowerCase(),
    }))
  const grouped = new Map<string, typeof cards>()
  for (const card of cards) {
    const key = `${card.name.trim().toLocaleLowerCase("ru")}|${card.address.trim().toLocaleLowerCase("ru")}`
    const group = grouped.get(key) ?? []
    group.push(card)
    grouped.set(key, group)
  }
  const clients = [...grouped.values()].map((group) => {
    return group.find((card) => passwords[card.id]) ?? group[0]
  }).filter((client): client is NonNullable<typeof client> => Boolean(client))
  const byName = new Map<string, typeof clients>()
  for (const client of clients) {
    const key = client.name.trim().toLocaleLowerCase("ru")
    const group = byName.get(key) ?? []
    group.push(client)
    byName.set(key, group)
  }
  const organizations = [...byName.values()].map((group) => {
    const owner =
      group.find((card) => pathById.has(card.id) && passwords[card.id]) ??
      group.find((card) => pathById.has(card.id)) ??
      group.find((card) => passwords[card.id]) ??
      group[0]
    const addresses = [...new Set(group.map((card) => card.address.trim()).filter(Boolean))].sort((left, right) =>
      left.localeCompare(right, "de"),
    )
    return { ...owner, addresses }
  })
  const emailCount = new Map<string, number>()
  for (const client of organizations) {
    if (!client.email) continue
    emailCount.set(client.email, (emailCount.get(client.email) ?? 0) + 1)
  }
  const sharedEmail = new Set(
    [...emailCount].flatMap(([email, count]) => (count > 1 ? [email] : [])),
  )
  const rows = organizations
    .map((client) => {
      const subscriber = subscriberById.get(client.id)
      const needsPortal = !pathById.has(client.id)
      const bakery = bakeryById.get(client.id) ?? (subscriber ? portalBakeryFromCard(subscriber) : "")
      const portalPath =
        pathById.get(client.id) ?? pathByName.get(client.name.trim().toLocaleLowerCase("ru")) ?? ""
      return {
        id: client.id,
        name: client.name,
        address: client.addresses[0] ?? client.address,
        addresses: client.addresses,
        login: passwords[client.id]?.login || (sharedEmail.has(client.email) ? "" : client.email),
        password: passwords[client.id]?.password ?? "",
        hasPassword: Boolean(passwords[client.id]),
        href: portalPath ? `${origin}${portalPath}` : "",
        guide: guideFromStore(
          guides,
          [client.id],
          portalOrderHint((bakery || "Kockartz") as PortalBakery, hintDay, client.id),
        ),
        needsPortal,
        portalBakery: bakery,
      }
    })
    .sort((left, right) => left.name.localeCompare(right.name, "ru"))

  if (rows.length === 0) {
    return <p className="text-sm text-muted-foreground">Активных B2B-клиентов нет.</p>
  }

  return <B2bPasswordBoard clients={rows} />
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
