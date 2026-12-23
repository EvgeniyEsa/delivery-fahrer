"use server"

import { revalidatePath } from "next/cache"

import { aboSubscriberId } from "@/lib/abo-cabinet"
import { portalSessionMatches } from "@/lib/b2b-passwords"
import { aboHousehold, portalByToken, portalSubscriber } from "@/lib/b2b-portals"
import { normalizeClientBilling, saveClientBilling } from "@/lib/client-billing"
import { updateClientContact } from "@/lib/subscribers"

export type ClientSettingsState = { ok: true } | { ok: false; error: string } | null

export async function saveClientSettings(
  _previous: ClientSettingsState,
  formData: FormData,
): Promise<ClientSettingsState> {
  const token = String(formData.get("token") ?? "").trim()
  const base = String(formData.get("base") ?? "")
  const subscriberId = await settingsSubscriberId(token, base)
  if (!subscriberId || !(await portalSessionMatches(subscriberId))) {
    return { ok: false, error: "Dieser Bestelllink ist ungültig." }
  }
  const subscriber = await portalSubscriber(subscriberId)
  if (!subscriber) return { ok: false, error: "Dieser Bestelllink ist ungültig." }
  if (base === "/abo" && subscriber.segment !== "b2c") {
    return { ok: false, error: "Dieser Bestelllink ist ungültig." }
  }

  const prepared = normalizeClientBilling(subscriberId, {
    contact: String(formData.get("contact") ?? ""),
    company: String(formData.get("company") ?? ""),
    deliveryAddress: String(formData.get("deliveryAddress") ?? ""),
    billingAddress: String(formData.get("billingAddress") ?? ""),
    phone: String(formData.get("phone") ?? ""),
    email: String(formData.get("email") ?? ""),
    recipient: String(formData.get("recipient") ?? "person"),
  })
  if (!prepared.ok) return prepared

  const household = await aboHousehold(subscriberId)
  const ids = household.ids.length > 0 ? household.ids : [subscriberId]
  const saved = await saveClientBilling(ids, prepared.billing)
  if (!saved) return { ok: false, error: "Die Angaben konnten nicht gespeichert werden." }

  const contact = await updateClientContact(ids, {
    address: prepared.billing.deliveryAddress,
    phone: prepared.billing.phone,
    email: prepared.billing.email,
  })
  if (!contact.ok) return contact

  revalidatePath(`${base}/${token}`)
  revalidatePath(`${base}/${token}/einstellungen`)
  revalidatePath(`${base}/${token}/rechnungen`)
  revalidatePath("/invoices")
  revalidatePath("/routes")
  revalidatePath("/driver")
  return { ok: true }
}

async function settingsSubscriberId(token: string, base: string) {
  if (base === "/abo") return aboSubscriberId(token)
  if (base !== "/order") return ""
  const portal = await portalByToken(token)
  return portal?.subscriberId ?? ""
}
