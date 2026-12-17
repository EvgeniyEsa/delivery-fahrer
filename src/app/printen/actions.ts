"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import { keepBakeryLines } from "@/app/order/[token]/actions"
import { notifyOnTimeB2bOrder } from "@/lib/b2b-order-notice"
import {
  bakeryClosedText,
  catalogRolls,
  formatPortalDay,
  lieferscheinMark,
  portalDayOrder,
  portalOrderBounds,
  portalSubscriber,
} from "@/lib/b2b-portals"
import { readClosureStore, subscriberClosedOn } from "@/lib/bakery-closures"
import { deskDay } from "@/lib/desk-orders"
import {
  mergePrintenOrder,
  printenDayChangesClosed,
  printenOrderCatalog,
  printenSlipLineName,
  readPrintenDayOrder,
  readPrintenItemOrder,
  savePrintenDayOrder as storePrintenDayOrder,
  writePrintenItemOrder,
} from "@/lib/printen-day-orders"
import { printenIsHidden, readHiddenPrinten } from "@/lib/printen-hidden"
import { applyPrintenNames, printenDisplayName, readPrintenNames } from "@/lib/printen-names"
import { saveEveningOrder } from "@/lib/evening-orders"
import { notifyLateHotelChange } from "@/lib/hotel-change-notice"
import { diffOrderLines, LANDHAUS_SUBSCRIBER_ID, orderChangeIsLate, type OrderVersion } from "@/lib/order-changes"
import { verifyPrintenLogin } from "@/lib/printen-access"
import { ledgerStock, listLedgerEntries } from "@/lib/printen-ledger"
import { savePrintenPhoto as storePrintenPhoto } from "@/lib/printen-photos"
import { hasOfficeSession } from "@/lib/office-session"
import { closePrintenSession, hasPrintenSession, openPrintenSession } from "@/lib/printen-session"
import { dayIsPaused } from "@/lib/subscription-pause"

export type PrintenLoginState = { ok: false; error: string } | null

export async function loginPrinten(_previous: PrintenLoginState, formData: FormData): Promise<PrintenLoginState> {
  const record = await verifyPrintenLogin(String(formData.get("name") ?? ""), String(formData.get("password") ?? ""))
  if (!record) return { ok: false, error: "Name oder Passwort passen nicht." }
  if (!(await openPrintenSession())) return { ok: false, error: "Der Zugang konnte nicht geöffnet werden." }
  redirect("/printen")
}

export async function logoutPrinten() {
  await closePrintenSession()
  redirect("/printen")
}

export type PrintenOrderState =
  | { ok: true; pieces: number; changed: boolean; dayLabel: string }
  | { ok: false; error: string }
  | null

export async function savePrintenOrder(_previous: PrintenOrderState, formData: FormData): Promise<PrintenOrderState> {
  if (!(await hasPrintenSession())) return { ok: false, error: "Bitte zuerst anmelden." }
  const subscriberId = String(formData.get("subscriber") ?? "").trim()
  const subscriber = await portalSubscriber(subscriberId)
  if (!subscriber) return { ok: false, error: "Diesen Kunden gibt es nicht." }

  const day = deskDay(String(formData.get("day") ?? ""))
  if (String(formData.get("day") ?? "") !== day) return { ok: false, error: "Dieses Datum kann nicht bestellt werden." }
  const bounds = portalOrderBounds()
  if (day < bounds.min || day > bounds.max) return { ok: false, error: "Dieses Datum kann nicht bestellt werden." }
  const target = await portalDayOrder(subscriberId, day)
  const owner = (await portalSubscriber(target.subscriberId)) ?? subscriber
  if (dayIsPaused(owner.pauses, day)) return { ok: false, error: "Das Abo ist an diesem Tag pausiert." }
  if (subscriberClosedOn(owner, day, await readClosureStore())) {
    return { ok: false, error: "An diesem Tag ist geschlossen. Eine Bestellung ist nicht möglich." }
  }

  const rolls = await catalogRolls()
  const lines = []
  for (const roll of rolls) {
    const raw = String(formData.get(`qty-${roll.id}`) ?? "").trim()
    if (!raw) continue
    const quantity = Number(raw)
    if (!Number.isInteger(quantity) || quantity < 0 || quantity > 999) {
      return { ok: false, error: "Bitte ganze Mengen von 0 bis 999 eintragen." }
    }
    if (quantity === 0) continue
    lines.push({ name: roll.name, quantity, article: roll.sku })
  }
  if (lines.length === 0) return { ok: false, error: "Bitte mindestens eine Menge eintragen." }

  const accepted = await keepBakeryLines(lines, target.lines, day, target.subscriberId, rolls)
  if (!accepted.ok) return { ok: false, error: accepted.error || bakeryClosedText("Heidbüchel", day) }
  const orderLines = accepted.lines
  const previous = target.versions
  const saved = await saveEveningOrder(target.subscriberId, day, orderLines)
  if (!saved.ok) return { ok: false, error: "Die Bestellung konnte nicht gespeichert werden." }

  const versions: OrderVersion[] = saved.record.versions.map((version) => ({
    at: version.at,
    lines: version.lines.map(({ name, quantity }) => ({ name, quantity })),
  }))
  const latest = versions.at(-1)
  const at = latest?.at
  const landhaus = target.subscriberId === LANDHAUS_SUBSCRIBER_ID
  if (saved.changed && at && latest) {
    const baseline = previous.at(-1)?.lines ?? target.lines
    const first = previous.length === 0 && (target.lines.length === 0 || diffOrderLines(baseline, latest.lines).length === 0)
    const notice = {
      customerName: owner.name,
      deliveryDay: day,
      mark: lieferscheinMark(target.subscriberId),
      at,
      before: baseline,
      after: latest.lines,
      first,
    }
    if (orderChangeIsLate(day, at) && (previous.length > 0 || landhaus)) await notifyLateHotelChange(notice)
    else await notifyOnTimeB2bOrder(notice)
  }

  revalidatePath("/driver")
  revalidatePath("/routes")
  revalidatePath("/subscriptions")
  revalidatePath("/orders")
  revalidatePath("/dashboard")
  revalidatePath("/printen")
  return { ok: true, pieces: orderLines.reduce((sum, line) => sum + line.quantity, 0), changed: saved.changed, dayLabel: formatPortalDay(day) }
}

export type PrintenPhotoState = { ok: true; updatedAt: string } | { ok: false; error: string }

export async function savePrintenPhoto(formData: FormData): Promise<PrintenPhotoState> {
  if (!(await hasPrintenSession()) && !(await hasOfficeSession())) return { ok: false, error: "Bitte zuerst anmelden." }
  const party = String(formData.get("party") ?? "").trim()
  const item = String(formData.get("item") ?? "").trim()
  const file = formData.get("photo")
  if (!party || !item || !(file instanceof File)) return { ok: false, error: "Das Foto konnte nicht gespeichert werden." }
  const names = await readPrintenNames()
  const hidden = await readHiddenPrinten()
  const stock = applyPrintenNames(ledgerStock(await listLedgerEntries()), names)
  if (printenIsHidden(party, item, hidden) || !stock.some((row) => row.party === party && row.item === item)) {
    return { ok: false, error: "Diesen Printen gibt es nicht." }
  }
  const saved = await storePrintenPhoto(party, item, new Uint8Array(await file.arrayBuffer()))
  if (!saved.ok) {
    if (saved.error === "type") return { ok: false, error: "Bitte ein JPEG, PNG oder WebP." }
    if (saved.error === "size") return { ok: false, error: "Das Foto ist zu groß." }
    return { ok: false, error: "Das Foto konnte nicht gespeichert werden." }
  }
  revalidatePath("/printen")
  revalidatePath("/ledger")
  return { ok: true, updatedAt: saved.updatedAt }
}

export type PrintenDayOrderState =
  | { ok: true; day: string; pieces: number; dayLabel: string; versions: OrderVersion[] }
  | { ok: false; day: string; error: string }
  | null

export async function savePrintenDayOrder(
  _previous: PrintenDayOrderState,
  formData: FormData,
): Promise<PrintenDayOrderState> {
  const requested = String(formData.get("day") ?? "")
  const day = deskDay(requested)
  if (!(await hasPrintenSession())) return { ok: false, day, error: "Bitte zuerst anmelden." }
  if (requested !== day) return { ok: false, day, error: "Dieses Datum kann nicht bestellt werden." }
  if (printenDayChangesClosed(day)) {
    return { ok: false, day, error: "Nach 12 Uhr kann dieser Lieferschein nicht mehr geändert werden." }
  }
  const names = await readPrintenNames()
  const hidden = await readHiddenPrinten()
  const known = new Set(
    printenOrderCatalog(applyPrintenNames(ledgerStock(await listLedgerEntries()), names), names, hidden).map(
      (row) => `${row.party}\u0000${row.item}`,
    ),
  )
  const lines: { party: string; item: string; quantity: number }[] = []
  let index = 0
  while (formData.has(`party-${index}`)) {
    const party = String(formData.get(`party-${index}`) ?? "")
    const item = String(formData.get(`item-${index}`) ?? "")
    const raw = String(formData.get(`qty-${index}`) ?? "").trim()
    const quantity = raw === "" ? 0 : Number(raw)
    if (!known.has(`${party}\u0000${item}`)) return { ok: false, day, error: "Diese Printe gibt es nicht." }
    if (!Number.isInteger(quantity) || quantity < 0 || quantity > 999) {
      return { ok: false, day, error: "Bitte ganze Mengen von 0 bis 999 eintragen." }
    }
    if (quantity > 0) lines.push({ party, item, quantity })
    index += 1
  }
  if (lines.length === 0 && formData.get("clear") !== "1") {
    const current = await readPrintenDayOrder(day)
    if (current && current.lines.some((line) => line.quantity > 0)) {
      const versions =
        current.versions.length > 0
          ? current.versions
          : [
              {
                at: current.updatedAt,
                lines: current.lines.map((line) => ({
                  name: printenSlipLineName(line.party, line.item),
                  quantity: line.quantity,
                })),
              },
            ]
      return {
        ok: true,
        day,
        pieces: current.lines.reduce((sum, line) => sum + line.quantity, 0),
        dayLabel: formatPortalDay(day),
        versions,
      }
    }
  }
  const currentOrder = await readPrintenDayOrder(day)
  for (const line of currentOrder?.lines ?? []) {
    const item = printenDisplayName(line.party, line.item, names)
    if (line.quantity <= 0 || !printenIsHidden(line.party, item, hidden)) continue
    if (lines.some((saved) => saved.party === line.party && saved.item === item)) continue
    lines.push({ party: line.party, item, quantity: line.quantity })
  }
  const versions = await storePrintenDayOrder(day, lines)
  if (!versions) return { ok: false, day, error: "Die Bestellung konnte nicht gespeichert werden." }
  revalidatePath("/printen")
  revalidatePath("/driver")
  revalidatePath("/driver/printen")
  return {
    ok: true,
    day,
    pieces: lines.reduce((sum, line) => sum + line.quantity, 0),
    dayLabel: formatPortalDay(day),
    versions,
  }
}

async function canSortPrinten() {
  return (await hasPrintenSession()) || (await hasOfficeSession())
}

export async function savePrintenItemOrder(order: string[]) {
  if (!(await canSortPrinten())) return { ok: false as const, error: "Bitte zuerst anmelden." }
  if (!Array.isArray(order) || order.length > 400) {
    return { ok: false as const, error: "Die Reihenfolge konnte nicht gespeichert werden." }
  }
  const saved = await writePrintenItemOrder(order)
  if (!saved) return { ok: false as const, error: "Die Reihenfolge konnte nicht gespeichert werden." }
  revalidatePath("/printen")
  revalidatePath("/ledger")
  revalidatePath("/driver/printen")
  return { ok: true as const }
}

export async function savePrintenStockOrder(visible: string[]) {
  if (!(await canSortPrinten())) return { ok: false as const, error: "Bitte zuerst anmelden." }
  if (!Array.isArray(visible) || visible.length > 400) {
    return { ok: false as const, error: "Die Reihenfolge konnte nicht gespeichert werden." }
  }
  const saved = await writePrintenItemOrder(mergePrintenOrder(await readPrintenItemOrder(), visible))
  if (!saved) return { ok: false as const, error: "Die Reihenfolge konnte nicht gespeichert werden." }
  revalidatePath("/printen")
  revalidatePath("/ledger")
  revalidatePath("/driver/printen")
  return { ok: true as const }
}
