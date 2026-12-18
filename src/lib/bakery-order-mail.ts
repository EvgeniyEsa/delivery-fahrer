import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"

import { readClosureStore, subscriberClosedOn } from "@/lib/bakery-closures"
import { kockartzHotelIds, listB2bPortals } from "@/lib/b2b-portals"
import { addDays, formatDeliveryDay } from "@/lib/delivery-date"
import { listDriverStops } from "@/lib/driver-stops"
import { ledgerStock, listLedgerEntries } from "@/lib/printen-ledger"
import { applyPrintenNames, printenDisplayName, readPrintenNames } from "@/lib/printen-names"
import { printenLinesKnownAt, readPrintenDayOrder } from "@/lib/printen-day-orders"
import { printenBakeryDelta } from "@/lib/printen-pickup"
import { listEveningOrderRecords } from "@/lib/evening-orders"
import { deliverBakeryLetter } from "@/lib/bakery-sent"
import { MAILBOX_MISSING } from "@/lib/mail"
import { mossDeliveriesOrderedOn } from "@/lib/moss-orders"
import { listShopifyOrdersSince } from "@/lib/orders"
import { omitFromBakerOrder } from "@/lib/delivery-bakeries"
import { bakeryForArticle, isEggName, normalizeArticle } from "@/lib/product-article"
import type { DriverBakery } from "@/lib/product-photos"
import { getShopifyDeliveryDates, getShopifyOrderItems } from "@/lib/shopify"
import { readCancelledOrders } from "@/lib/cancelled-orders"
import { readSkippedTourOrders } from "@/lib/skipped-tour-orders"
import { postSlackText } from "@/lib/slack"
import { readStoredText, writeDataText } from "@/lib/stored-json"
import { dayIsPaused } from "@/lib/subscription-pause"
import { listSubscribers } from "@/lib/subscribers"

export const BAKERY_MAIL_ORDER = ["Heidbüchel", "Kockartz", "Moss"] as const satisfies readonly DriverBakery[]

const FILE = path.join(process.cwd(), "data", "bakery-mail.json")
const OBJECT = "bakery-mail.json"
const RETRY_MS = 10 * 60 * 1000
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const MAIL_HOUR = 17
const MAIL_MINUTE = 1
const MAIL_CLOCK = `${String(MAIL_HOUR).padStart(2, "0")}:${String(MAIL_MINUTE).padStart(2, "0")}`
const NACH_HOUR = 21
const NACH_MINUTE = 1
const PRINTEN_CUTOFF_HOUR = 21
const MAIL_PREVIEW_TO = ""

type MailKind = "order" | "nachbestellung"

type MailRun = {
  day: string
  bakery: DriverBakery
  deliveries: string[]
  at: string | null
  error: string | null
  pieces: number
  attemptedAt: string
  copied: boolean
  kind: MailKind
}

type MailStore = {
  emails: Partial<Record<DriverBakery, string>>
  runs: MailRun[]
  previews: MailRun[]
  updatedAt: string
}

export type BakeryMailRow = {
  bakery: DriverBakery
  email: string
  schedule: string
  status: string
}

let ticking = false

export function startBakeryOrderMail() {
  const state = globalThis as { bakeryOrderMail?: boolean }
  if (state.bakeryOrderMail) return
  state.bakeryOrderMail = true
  const tick = () => {
    void runDueBakeryMails().catch((error) => {
      console.error("[bakery mail]", error instanceof Error ? error.message : "failed")
    })
  }
  setInterval(tick, 30_000)
  tick()
}

export async function bakeryMailRows(now: Date): Promise<BakeryMailRow[]> {
  const store = await readStore()
  const sendDay = berlinDate(now)
  return BAKERY_MAIL_ORDER.map((bakery) => ({
    bakery,
    email: store.emails[bakery] ?? "",
    schedule: scheduleText(bakery),
    status: statusText(bakery, store, sendDay, now),
  }))
}

export async function saveBakeryMailEmails(emails: Record<DriverBakery, string>) {
  for (const bakery of BAKERY_MAIL_ORDER) {
    const email = emails[bakery]?.trim() ?? ""
    if (email && !EMAIL.test(email)) return { ok: false as const, error: `Проверьте почту ${bakery}.` }
  }
  const store = await readStore()
  store.emails = {}
  for (const bakery of BAKERY_MAIL_ORDER) {
    const email = emails[bakery]?.trim() ?? ""
    if (email) store.emails[bakery] = email
  }
  const saved = await writeStore(store)
  if (!saved) return { ok: false as const, error: "Не удалось сохранить почту." }
  return { ok: true as const }
}

export async function saveOneBakeryEmail(bakery: DriverBakery, email: string) {
  const store = await readStore()
  const emails = {
    Heidbüchel: store.emails.Heidbüchel ?? "",
    Kockartz: store.emails.Kockartz ?? "",
    Moss: store.emails.Moss ?? "",
  } satisfies Record<DriverBakery, string>
  emails[bakery] = email
  return saveBakeryMailEmails(emails)
}

export async function runDueBakeryMails(now = new Date()) {
  if (ticking) return
  if (!mailDue(now) && !nachbestellungDue(now)) return
  ticking = true
  try {
    const sendDay = berlinDate(now)
    const store = await readStore()
    let changed = false
    const preview = MAIL_PREVIEW_TO
    if (mailDue(now)) {
    for (const bakery of BAKERY_MAIL_ORDER) {
      const deliveries = deliveryDays(bakery, sendDay)
      if (deliveries.length === 0) continue
      const email = preview || (store.emails[bakery]?.trim() ?? "")
      const history = preview ? store.previews : store.runs
      const previous = history.find((run) => run.day === sendDay && run.bakery === bakery && run.kind !== "nachbestellung")
      const emailSettled = Boolean(previous?.at)
      const slackSettled = Boolean(previous?.copied)
      if (emailSettled && (preview || slackSettled)) continue
      if (!email && slackSettled) continue
      const emailWaiting =
        !preview && !emailSettled && previous != null && Date.now() - Date.parse(previous.attemptedAt) < RETRY_MS
      if (emailWaiting && slackSettled) continue
      const sections = []
      for (const day of deliveries) {
        sections.push({ day, lines: await linesFor(day, bakery, sendDay) })
      }
      const filled = sections.filter((section) => section.lines.length > 0)
      const pieces = filled.reduce(
        (sum, section) => sum + section.lines.reduce((inner, line) => inner + line.quantity, 0),
        0,
      )
      const attemptedAt = new Date().toISOString()
      if (pieces === 0 && !preview) {
        remember(store, {
          day: sendDay,
          bakery,
          deliveries,
          at: attemptedAt,
          error: null,
          pieces: 0,
          attemptedAt,
          copied: true,
          kind: "order",
        })
        changed = true
        continue
      }
      const letter = orderLetter(bakery, pieces > 0 ? filled : sections, addDays(sendDay, 1), sendDay)
      let copied = slackSettled
      if (!preview && !copied) {
        try {
          await postSlackText([letter.subject, "", letter.text].join("\n"))
          copied = true
        } catch (error) {
          console.error("[bakery mail] slack", bakery, error instanceof Error ? error.message : "failed")
        }
      }
      if (emailSettled || emailWaiting || !email) {
        remember(store, {
          day: sendDay,
          bakery,
          deliveries,
          at: previous?.at ?? null,
          error: email ? (previous?.error ?? null) : "Почта не указана, письмо не уйдёт.",
          pieces,
          attemptedAt: emailWaiting || emailSettled ? (previous?.attemptedAt || attemptedAt) : attemptedAt,
          copied,
          kind: "order",
        })
        changed = true
        continue
      }
      const subject = preview ? `Test: ${letter.subject}` : letter.subject
      const sent = await deliverBakeryLetter(email, subject, letter.text, letter.html)
      if (!sent.ok) {
        console.error("[bakery mail] send", bakery, sent.error.replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, "[email]").slice(0, 240))
      }
      const run = {
        day: sendDay,
        bakery,
        deliveries,
        at: sent.ok ? attemptedAt : null,
        error: sent.ok ? null : sent.error === MAILBOX_MISSING ? MAILBOX_MISSING : "Письмо не ушло.",
        pieces,
        attemptedAt,
        copied,
        kind: "order",
      } satisfies MailRun
      if (preview) {
        store.previews = [run, ...store.previews.filter((item) => !(item.day === run.day && item.bakery === run.bakery))].slice(0, 90)
        const detail = sent.ok ? "sent" : sent.error.replace(/\s+/g, " ").slice(0, 240)
        console.log("[bakery mail] preview", bakery, sent.ok ? "sent" : "failed", pieces, detail)
      } else {
        remember(store, run)
      }
      changed = true
    }
    }
    if (await sendNachbestellungen(store, now)) changed = true
    if (changed) await writeStore(store)
  } finally {
    ticking = false
  }
}

function mailDue(now: Date) {
  const clock = berlinClock(now)
  const hour = MAIL_PREVIEW_TO ? 14 : MAIL_HOUR
  const minute = MAIL_PREVIEW_TO ? 15 : MAIL_MINUTE
  return clock.hour > hour || (clock.hour === hour && clock.minute >= minute)
}

function nachbestellungDue(now: Date) {
  const clock = berlinClock(now)
  return clock.hour > NACH_HOUR || (clock.hour === NACH_HOUR && clock.minute >= NACH_MINUTE)
}

async function sendNachbestellungen(store: MailStore, now: Date) {
  if (!nachbestellungDue(now)) return false
  const sendDay = berlinDate(now)
  const deliveryDay = addDays(sendDay, 1)
  const stillOpen = BAKERY_MAIL_ORDER.some((bakery) => {
    const previous = store.runs.find((run) => run.day === sendDay && run.bakery === bakery && run.kind === "nachbestellung")
    const email = store.emails[bakery]?.trim() ?? ""
    if (previous?.at && previous.copied) return false
    if (!email && previous?.copied) return false
    const waiting = previous != null && !previous.at && Date.now() - Date.parse(previous.attemptedAt) < RETRY_MS
    return !(waiting && previous?.copied)
  })
  if (!stillOpen) return false
  const grouped = await collectNachbestellung(deliveryDay, sendDay)
  let changed = false
  for (const bakery of BAKERY_MAIL_ORDER) {
    const lines = grouped.get(bakery) ?? []
    const extraDays = deliveryDays(bakery, sendDay).filter((day) => day !== deliveryDay)
    const extra = []
    for (const day of extraDays) {
      const printen = await printenNachLines(day, bakery, sendDay)
      if (printen.length > 0) extra.push({ day, lines: printen })
    }
    const sections = [...(lines.length > 0 ? [{ day: deliveryDay, lines }] : []), ...extra]
    const previous = store.runs.find((run) => run.day === sendDay && run.bakery === bakery && run.kind === "nachbestellung")
    const email = store.emails[bakery]?.trim() ?? ""
    if (previous?.at && previous.copied) continue
    if (!email && previous?.copied) continue
    const emailWaiting = previous != null && !previous.at && Date.now() - Date.parse(previous.attemptedAt) < RETRY_MS
    if (emailWaiting && previous?.copied) continue
    const pieces = sections.reduce((sum, section) => sum + section.lines.reduce((inner, line) => inner + line.quantity, 0), 0)
    const attemptedAt = new Date().toISOString()
    const deliveries = sections.length > 0 ? sections.map((section) => section.day) : [deliveryDay]
    if (pieces === 0) {
      if (previous?.at) continue
      remember(store, {
        day: sendDay,
        bakery,
        deliveries,
        at: attemptedAt,
        error: null,
        pieces: 0,
        attemptedAt,
        copied: true,
        kind: "nachbestellung",
      })
      changed = true
      continue
    }
    const letter = nachbestellungLetter(bakery, sections, sendDay)
    let copied = Boolean(previous?.copied)
    if (!copied) {
      try {
        await postSlackText([letter.subject, bakery, "", letter.text].join("\n"))
        copied = true
      } catch (error) {
        console.error("[bakery mail] slack", bakery, error instanceof Error ? error.message : "failed")
      }
    }
    if (previous?.at || !email) {
      remember(store, {
        day: sendDay,
        bakery,
        deliveries,
        at: previous?.at ?? null,
        error: email ? (previous?.error ?? null) : "Почта не указана, письмо не уйдёт.",
        pieces,
        attemptedAt: previous?.at || emailWaiting ? (previous?.attemptedAt || attemptedAt) : attemptedAt,
        copied,
        kind: "nachbestellung",
      })
      changed = true
      continue
    }
    const sent = await deliverBakeryLetter(email, letter.subject, letter.text, letter.html)
    remember(store, {
      day: sendDay,
      bakery,
      deliveries,
      at: sent.ok ? attemptedAt : null,
      error: sent.ok ? null : sent.error === MAILBOX_MISSING ? MAILBOX_MISSING : "Письмо не ушло.",
      pieces,
      attemptedAt,
      copied,
      kind: "nachbestellung",
    })
    changed = true
  }
  return changed
}

type NachLine = { name: string; article: string; quantity: number }

async function collectNachbestellung(deliveryDay: string, sendDay: string) {
  const grouped = new Map<DriverBakery, Map<string, NachLine>>()
  const [subscribers, records, portals, closures] = await Promise.all([
    listSubscribers(),
    listEveningOrderRecords(),
    listB2bPortals(),
    readClosureStore(),
  ])
  const hotels = kockartzHotelIds(portals)
  const portalBakery = new Map(portals.map((portal) => [portal.subscriberId, portal.bakery]))
  for (const subscriber of subscribers) {
    if (subscriber.archivedAt || (subscriber.segment !== "b2b" && subscriber.segment !== "b2c")) continue
    if (dayIsPaused(subscriber.pauses, deliveryDay) || subscriberClosedOn(subscriber, deliveryDay, closures)) continue
    const record = records.get(`${subscriber.id}|${deliveryDay}`)
    const versions = record?.versions ?? []
    const baselineVersion = [...versions].reverse().find((version) => version.at && !arrivedAfterMainMail(version.at, sendDay))
    const latest = versions.at(-1)?.lines ?? []
    const standing = subscriber.deliveryDates.includes(deliveryDay) ? subscriber.products : []
    const hotel = hotels.has(subscriber.id)
    const baseline = baselineVersion ? baselineVersion.lines : hotel ? [] : standing
    const current = record && latest.length === 0 ? [] : latest.length > 0 ? latest : hotel ? [] : standing
    addDelta(
      grouped,
      current,
      higherQuantities(baseline, record?.mainMailCover?.lines ?? []),
      portalBakery.get(subscriber.id) ?? "",
      deliveryDay,
    )
  }
  for (const line of await shopifyNachbestellung(deliveryDay, sendDay)) {
    addLine(grouped, line, "", deliveryDay)
  }
  for (const bakery of BAKERY_MAIL_ORDER) {
    for (const line of await printenNachLines(deliveryDay, bakery, sendDay)) addLine(grouped, line, bakery, deliveryDay)
  }
  return new Map(
    [...grouped].map(([bakery, lines]) => [bakery, [...lines.values()].sort((left, right) => left.name.localeCompare(right.name, "de"))]),
  )
}

function addDelta(
  grouped: Map<DriverBakery, Map<string, NachLine>>,
  current: NachLine[],
  baseline: NachLine[],
  fallbackBakery: string,
  deliveryDay: string,
) {
  const before = quantities(baseline)
  for (const line of current) {
    const key = lineKey(line)
    const extra = line.quantity - (before.get(key) ?? 0)
    if (extra <= 0) continue
    addLine(grouped, { ...line, quantity: extra }, fallbackBakery, deliveryDay)
    before.set(key, (before.get(key) ?? 0) + extra)
  }
}

function addLine(
  grouped: Map<DriverBakery, Map<string, NachLine>>,
  line: NachLine,
  fallbackBakery: string,
  deliveryDay: string,
) {
  const name = line.name.trim()
  if (!name || line.quantity <= 0 || /^(lieferung|delivery|tip|trinkgeld)$/i.test(name)) return
  const article = normalizeArticle(line.article ?? "")
  const fromArticle = bakeryForArticle(article)
  const bakery = isDriverBakery(fromArticle)
    ? fromArticle
    : isEggName(name) && !article
      ? "Heidbüchel"
      : isDriverBakery(fallbackBakery)
        ? fallbackBakery
        : ""
  if (!bakery || omitFromBakerOrder({ name, article }, bakery, deliveryDay)) return
  const rows = grouped.get(bakery) ?? new Map<string, NachLine>()
  const key = lineKey({ name, article })
  const existing = rows.get(key)
  if (existing) existing.quantity += line.quantity
  else rows.set(key, { name, article, quantity: line.quantity })
  grouped.set(bakery, rows)
}

function higherQuantities(left: NachLine[], right: NachLine[]) {
  const map = new Map<string, NachLine>()
  for (const line of [...left, ...right]) {
    const key = lineKey(line)
    const existing = map.get(key)
    if (!existing || line.quantity > existing.quantity) {
      map.set(key, { name: line.name, article: normalizeArticle(line.article ?? ""), quantity: line.quantity })
    }
  }
  return [...map.values()]
}

function quantities(lines: NachLine[]) {
  const map = new Map<string, number>()
  for (const line of lines) map.set(lineKey(line), (map.get(lineKey(line)) ?? 0) + line.quantity)
  return map
}

function lineKey(line: { name: string; article?: string }) {
  return `${normalizeArticle(line.article ?? "")}|${line.name.trim().toLocaleLowerCase("de-DE")}`
}

function isDriverBakery(value: string): value is DriverBakery {
  return value === "Heidbüchel" || value === "Moss" || value === "Kockartz"
}

export function arrivedAfterMainMail(atIso: string, sendDay: string) {
  const date = new Date(atIso)
  if (Number.isNaN(date.getTime())) return false
  const day = berlinDate(date)
  if (day > sendDay) return true
  if (day < sendDay) return false
  const clock = berlinClock(date)
  return clock.hour > MAIL_HOUR || (clock.hour === MAIL_HOUR && clock.minute >= MAIL_MINUTE)
}

export function arrivedAtOrAfterPrintenCutoff(atIso: string, sendDay: string) {
  const date = new Date(atIso)
  if (Number.isNaN(date.getTime())) return true
  const day = berlinDate(date)
  if (day > sendDay) return true
  if (day < sendDay) return false
  return berlinClock(date).hour >= PRINTEN_CUTOFF_HOUR
}

async function shopifyNachbestellung(deliveryDay: string, sendDay: string): Promise<NachLine[]> {
  try {
    const since = berlinWallToUtc(sendDay, MAIL_HOUR, MAIL_MINUTE)
    const placed = await listShopifyOrdersSince(since)
    const late = placed.filter((order) => arrivedAfterMainMail(order.createdAt, sendDay))
    if (late.length === 0) return []
    const [dates, skipped, cancelled] = await Promise.all([
      getShopifyDeliveryDates(late.map((order) => order.id)),
      readSkippedTourOrders(),
      readCancelledOrders(),
    ])
    const skippedShopify = new Set([...skipped.shopifyIds, ...cancelled.shopifyIds])
    const ids = late.flatMap((order) =>
      dates.get(order.id) === deliveryDay && !skippedShopify.has(order.id) ? [order.id] : [],
    )
    if (ids.length === 0) return []
    const items = await getShopifyOrderItems(ids)
    return ids.flatMap((id) =>
      (items.get(id) ?? []).flatMap((item) => {
        const quantity = item.quantity
        if (!Number.isFinite(quantity) || quantity <= 0) return []
        return [{ name: item.name, article: item.sku ?? "", quantity }]
      }),
    )
  } catch (error) {
    console.error("[bakery mail] shopify", error instanceof Error ? error.message : "failed")
    return []
  }
}

function berlinWallToUtc(day: string, hour: number, minute: number) {
  const [year, month, date] = day.split("-").map(Number)
  let utc = Date.UTC(year, month - 1, date, hour, minute)
  for (let step = 0; step < 3; step += 1) {
    const clock = berlinClock(new Date(utc))
    const shownDay = berlinDate(new Date(utc))
    const [shownYear, shownMonth, shownDate] = shownDay.split("-").map(Number)
    const shown = Date.UTC(shownYear, shownMonth - 1, shownDate, clock.hour, clock.minute)
    const wanted = Date.UTC(year, month - 1, date, hour, minute)
    if (shown === wanted) break
    utc += wanted - shown
  }
  return new Date(utc).toISOString()
}

function deliveryDays(bakery: DriverBakery, sendDay: string) {
  if (bakery === "Moss") return mossDeliveriesOrderedOn(sendDay)
  return [addDays(sendDay, 1)]
}

async function linesFor(day: string, bakery: DriverBakery, sendDay: string) {
  const stops = await listDriverStops(day)
  const pickup = stops.find((stop) => stop.id.startsWith("pick:") && stop.bakery === bakery)
  const rolls = (pickup?.items ?? []).flatMap((item) => {
    if (item.quantity <= 0 || item.name === "Trinkgeld" || omitFromBakerOrder(item, bakery, day)) return []
    return [{ name: item.name, article: item.article, quantity: item.quantity }]
  })
  const printen = await printenMailLines(day, bakery, sendDay, "main")
  return mergeMailLines([...rolls, ...printen])
}

async function printenMailLines(day: string, bakery: DriverBakery, sendDay: string, kind: "main" | "nach") {
  const order = await readPrintenDayOrder(day)
  const names = await readPrintenNames()
  const named = (lines: ReturnType<typeof printenLinesKnownAt>) =>
    lines.map((line) => ({
      ...line,
      item: printenDisplayName(line.party, line.item, names),
    }))
  const before = named(printenLinesKnownAt(order, (at) => !arrivedAfterMainMail(at, sendDay)))
  const stock = applyPrintenNames(ledgerStock(await listLedgerEntries()), names)
  if (kind === "main") return printenBakeryDelta(stock, [], before, bakery)
  const untilNine = named(printenLinesKnownAt(order, (at) => !arrivedAtOrAfterPrintenCutoff(at, sendDay)))
  return printenBakeryDelta(stock, before, untilNine, bakery)
}

async function printenNachLines(day: string, bakery: DriverBakery, sendDay: string) {
  return printenMailLines(day, bakery, sendDay, "nach")
}

function mergeMailLines(lines: Array<{ name: string; article: string; quantity: number }>) {
  const map = new Map<string, { name: string; article: string; quantity: number }>()
  for (const line of lines) {
    const key = `${line.article}|${line.name.trim().toLocaleLowerCase("de-DE")}`
    const existing = map.get(key)
    if (existing) existing.quantity += line.quantity
    else map.set(key, { name: line.name, article: line.article, quantity: line.quantity })
  }
  return [...map.values()]
}

function orderLetter(
  bakery: DriverBakery,
  sections: Array<{ day: string; lines: Array<{ name: string; quantity: number }> }>,
  subjectDay = "",
  orderDay = "",
) {
  const subjectDate = dottedDate(subjectDay || sections[0]?.day || "")
  const orderedOn = dottedDate(orderDay)
  const textBlocks = sections.flatMap((section) => [
    `Bestelldatum: ${orderedOn}`,
    `Lieferdatum: ${dottedDate(section.day)}`,
    "",
    bakery,
    "",
    "Produkt\tMenge",
    ...section.lines.map((line) => `${line.name}\t${line.quantity}`),
    "",
  ])
  const htmlBlocks = sections
    .map(
      (section) => `<p>Bestelldatum: ${escapeHtml(orderedOn)}<br>Lieferdatum: ${escapeHtml(dottedDate(section.day))}</p>
<p><strong>${escapeHtml(bakery)}</strong></p>
<table cellpadding="6" cellspacing="0" border="1" style="border-collapse:collapse">
<thead><tr><th align="left">Produkt</th><th align="right">Menge</th></tr></thead>
<tbody>
${section.lines.map((line) => `<tr><td>${escapeHtml(line.name)}</td><td align="right">${line.quantity}</td></tr>`).join("\n")}
</tbody>
</table>`,
    )
    .join("")
  return {
    subject: `Bestellung für morgen ${subjectDate}`,
    text: ["Guten Tag,", "", "anbei unsere Bestellung.", "", ...textBlocks, "Herzlichen Grüßen,", "Evgenii"].join("\n"),
    html: `<p>Guten Tag,</p><p>anbei unsere Bestellung.</p>${htmlBlocks}<p>Herzlichen Grüßen,<br>Evgenii</p>`,
  }
}

function nachbestellungLetter(
  bakery: DriverBakery,
  sections: Array<{ day: string; lines: Array<{ name: string; quantity: number }> }>,
  orderDay: string,
) {
  const letter = orderLetter(bakery, sections, sections[0]?.day ?? "", orderDay)
  const intro = "Nachbestellung für morgen."
  return {
    subject: `Nachbestellung für morgen ${dottedDate(sections[0]?.day ?? "")}`,
    text: letter.text.replace("anbei unsere Bestellung.", intro),
    html: letter.html.replace("anbei unsere Bestellung.", intro),
  }
}

function dottedDate(isoDate: string) {
  const [year, month, day] = isoDate.split("-")
  if (!year || !month || !day) return isoDate
  return `${day}.${month}.${year}`
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
}

function scheduleText(bakery: DriverBakery) {
  if (bakery === "Moss") {
    return `В ${MAIL_CLOCK} уходит заказ за два дня до доставки. В четверг — на субботу и воскресенье, в пятницу — на понедельник и вторник. В субботу и воскресенье письма нет. В 21:01 уходит Nachbestellung für morgen, если после ${MAIL_CLOCK} пришёл заказ на завтра. Printen после 21:00 пекарям не отправляем. Bio Eier и Weissbrot Хайдбюхелю не отправляем. Цветы не отправляем ни одному пекарю.`
  }
  return `Каждый день в ${MAIL_CLOCK} уходит заказ на следующий день. В 21:01 уходит Nachbestellung für morgen. Printen после 21:00 пекарям не отправляем. Bio Eier и Weissbrot Хайдбюхелю не отправляем. Цветы не отправляем ни одному пекарю.`
}

function statusText(bakery: DriverBakery, store: MailStore, sendDay: string, now: Date) {
  const deliveries = deliveryDays(bakery, sendDay)
  const when = deliveries.map((day) => formatDeliveryDay(day)).join(" и ")
  const run = store.runs.find((item) => item.day === sendDay && item.bakery === bakery && item.kind !== "nachbestellung")
  const main = mainStatus(bakery, store, when, run, now)
  const extra = store.runs.find((item) => item.day === sendDay && item.bakery === bakery && item.kind === "nachbestellung")
  return `${main} ${nachbestellungStatus(extra, now)}`.trim()
}

function mainStatus(
  bakery: DriverBakery,
  store: MailStore,
  when: string,
  run: MailRun | undefined,
  now: Date,
) {
  if (!when) return "Сегодня основной заказ не уходит."
  const copy = run?.copied ? " Копия в Slack отправлена." : ""
  if (run?.at && !run.error) {
    if (run.pieces === 0) return `На ${when} заказа нет, письмо не отправляли.`
    return `${formatClock(run.at)} ушло письмо на ${when}, ${run.pieces} шт.${copy}`
  }
  if (run?.error) return `${run.error}${copy}`
  if (!store.emails[bakery]) return "Почта не указана, письмо не уйдёт."
  const clock = berlinClock(now)
  const due = clock.hour > MAIL_HOUR || (clock.hour === MAIL_HOUR && clock.minute >= MAIL_MINUTE)
  return due ? `Письмо на ${when} ещё отправляется.` : `В ${MAIL_CLOCK} уйдёт заказ на ${when}.`
}

function nachbestellungStatus(run: MailRun | undefined, now: Date) {
  const copy = run?.copied && run.pieces > 0 ? " Копия в Slack отправлена." : ""
  if (run?.at && !run.error) {
    if (run.pieces === 0) return "В 21:01 дозаказа на завтра не было."
    return `В 21:01 ушло Nachbestellung für morgen, ${run.pieces} шт.${copy}`
  }
  if (run?.error) return `${run.error}${copy}`
  return nachbestellungDue(now) ? "Дозаказ на завтра ещё отправляется." : "В 21:01 уйдёт Nachbestellung für morgen."
}

function remember(store: MailStore, run: MailRun) {
  store.runs = [run, ...store.runs.filter((item) => !(item.day === run.day && item.bakery === run.bakery && item.kind === run.kind))].slice(0, 90)
}

function formatClock(iso: string) {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ""
  return new Intl.DateTimeFormat("ru-RU", {
    timeZone: "Europe/Berlin",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date)
}

function berlinDate(now: Date) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(now)
}

function berlinClock(now: Date) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Berlin",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now)
  const value = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? "0")
  return { hour: value("hour"), minute: value("minute") }
}

async function readStore(): Promise<MailStore> {
  const [localText, remoteText] = await Promise.all([readLocalText(), readStoredText(OBJECT)])
  return preferNewer(parseStore(localText), parseStore(remoteText))
}

function preferNewer(local: MailStore | null, remote: MailStore | null) {
  if (!local) return remote ?? emptyStore()
  if (!remote) return local
  if (remote.updatedAt > local.updatedAt) return remote
  return local
}

function emptyStore(): MailStore {
  return { emails: {}, runs: [], previews: [], updatedAt: "" }
}

function parseStore(text: string | null): MailStore | null {
  if (!text) return null
  try {
    const parsed: unknown = JSON.parse(text)
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null
    const record = parsed as { emails?: unknown; runs?: unknown; previews?: unknown; updatedAt?: unknown }
    const emails: MailStore["emails"] = {}
    if (record.emails && typeof record.emails === "object" && !Array.isArray(record.emails)) {
      for (const bakery of BAKERY_MAIL_ORDER) {
        const value = (record.emails as Record<string, unknown>)[bakery]
        if (typeof value === "string" && EMAIL.test(value.trim())) emails[bakery] = value.trim()
      }
    }
    const runs = Array.isArray(record.runs) ? record.runs.flatMap(parseRun) : []
    const previews = Array.isArray(record.previews) ? record.previews.flatMap(parseRun) : []
    return {
      emails,
      runs: runs.slice(0, 90),
      previews: previews.slice(0, 90),
      updatedAt: typeof record.updatedAt === "string" ? record.updatedAt : "",
    }
  } catch {
    return null
  }
}

function parseRun(value: unknown): MailRun[] {
  if (!value || typeof value !== "object") return []
  const run = value as Partial<MailRun>
  if (!run.day || !/^\d{4}-\d{2}-\d{2}$/.test(run.day)) return []
  if (run.bakery !== "Heidbüchel" && run.bakery !== "Kockartz" && run.bakery !== "Moss") return []
  const deliveries = Array.isArray(run.deliveries)
    ? run.deliveries.filter((day): day is string => typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day))
    : []
  return [
    {
      day: run.day,
      bakery: run.bakery,
      deliveries,
      at: typeof run.at === "string" ? run.at : null,
      error: typeof run.error === "string" ? run.error : null,
      pieces: typeof run.pieces === "number" && Number.isFinite(run.pieces) ? run.pieces : 0,
      attemptedAt: typeof run.attemptedAt === "string" ? run.attemptedAt : "",
      copied: run.copied === true,
      kind: run.kind === "nachbestellung" ? "nachbestellung" : "order",
    },
  ]
}

async function readLocalText() {
  try {
    return await readFile(FILE, "utf8")
  } catch {
    return null
  }
}

async function writeStore(store: MailStore) {
  store.updatedAt = new Date().toISOString()
  const body = `${JSON.stringify(store, null, 2)}\n`
  let local = false
  try {
    await mkdir(path.dirname(FILE), { recursive: true })
    await writeFile(FILE, body)
    local = true
  } catch {
    local = false
  }
  const remote = await writeDataText(OBJECT, body)
  if (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_SERVICE_ROLE_KEY) return remote
  return local || remote
}
