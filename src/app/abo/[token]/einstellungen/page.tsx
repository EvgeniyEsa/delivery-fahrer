import type { Metadata } from "next"
import { notFound, redirect } from "next/navigation"
import { connection } from "next/server"
import { Suspense } from "react"

import { ClientSettingsPage } from "@/components/client-settings-page"
import { aboSubscriberId } from "@/lib/abo-cabinet"
import { portalSessionMatches } from "@/lib/b2b-passwords"
import { portalSubscriber } from "@/lib/b2b-portals"

export const metadata: Metadata = {
  title: "Einstellungen",
}

export default function AboEinstellungenPage({
  params,
}: {
  params: Promise<{ token: string }>
}) {
  return (
    <Suspense fallback={<main className="mx-auto w-full max-w-2xl px-4 py-8">Einstellungen werden geladen…</main>}>
      <AboEinstellungenBody params={params} />
    </Suspense>
  )
}

async function AboEinstellungenBody({ params }: { params: Promise<{ token: string }> }) {
  await connection()
  const { token } = await params
  const subscriberId = aboSubscriberId(token)
  if (!subscriberId) notFound()
  if (!(await portalSessionMatches(subscriberId))) {
    redirect(`/order/login?next=${encodeURIComponent(token)}`)
  }
  const subscriber = await portalSubscriber(subscriberId)
  if (!subscriber || subscriber.segment !== "b2c") notFound()
  return <ClientSettingsPage token={token} base="/abo" subscriber={subscriber} />
}
