import type { Metadata } from "next"
import { notFound, redirect } from "next/navigation"
import { connection } from "next/server"
import { Suspense } from "react"

import { ClientSettingsPage } from "@/components/client-settings-page"
import { portalSessionMatches } from "@/lib/b2b-passwords"
import { portalByToken, portalSubscriber } from "@/lib/b2b-portals"

export const metadata: Metadata = {
  title: "Einstellungen",
}

export default function OrderEinstellungenPage({
  params,
}: {
  params: Promise<{ token: string }>
}) {
  return (
    <Suspense fallback={<main className="mx-auto w-full max-w-2xl px-4 py-8">Einstellungen werden geladen…</main>}>
      <OrderEinstellungenBody params={params} />
    </Suspense>
  )
}

async function OrderEinstellungenBody({ params }: { params: Promise<{ token: string }> }) {
  await connection()
  const { token } = await params
  const portal = await portalByToken(token)
  if (!portal) notFound()
  if (!(await portalSessionMatches(portal.subscriberId))) {
    redirect(`/order/login?next=${encodeURIComponent(token)}`)
  }
  const subscriber = await portalSubscriber(portal.subscriberId)
  if (!subscriber) notFound()
  return <ClientSettingsPage token={token} base="/order" subscriber={subscriber} />
}
