"use server"

import { redirect } from "next/navigation"

import { aboSubscriberId, aboTokenFor } from "@/lib/abo-cabinet"
import { listB2bPortals, portalByToken, portalSubscriber } from "@/lib/b2b-portals"
import { verifyB2bLogin } from "@/lib/b2b-passwords"
import { closeB2bSession, openB2bSession } from "@/lib/b2b-session"

export async function logoutB2b() {
  await closeB2bSession()
  redirect("/order/login")
}

export async function loginB2b(_previous: string | null, formData: FormData) {
  const record = await verifyB2bLogin(
    String(formData.get("login") ?? ""),
    String(formData.get("password") ?? ""),
  )
  if (!record) return "E-Mail, Name oder Passwort ist falsch."

  const opened = await openB2bSession(record.subscriberId)
  if (!opened) return "Anmeldung ist vorübergehend nicht möglich."

  const next = String(formData.get("next") ?? "").trim()
  const portal = next ? await portalByToken(next) : null
  if (portal && portal.subscriberId === record.subscriberId) {
    redirect(`/order/${portal.token}`)
  }
  const aboNext = next ? aboSubscriberId(next) : ""
  if (aboNext && aboNext === record.subscriberId) {
    redirect(`/abo/${next}`)
  }

  const own = (await listB2bPortals()).find((item) => item.subscriberId === record.subscriberId)
  if (own) redirect(`/order/${own.token}`)
  const subscriber = await portalSubscriber(record.subscriberId)
  const abo = subscriber?.segment === "b2c" ? aboTokenFor(subscriber.id) : ""
  if (abo) redirect(`/abo/${abo}`)
  return "Das Passwort stimmt. Für dieses Konto gibt es noch keine Bestellseite."
}
