import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"

import { addDays, formatDeliveryDay } from "@/lib/delivery-date"
import { listBakeryNotes, readBakeryNote } from "@/lib/bakery-notes"
import { listDriverStops } from "@/lib/driver-stops"
import { ledgerStock, listLedgerEntries } from "@/lib/printen-ledger"
import { applyPrintenNames, printenDisplayName, readPrintenNames } from "@/lib/printen-names"
import { printenLinesKnownAt, readPrintenDayOrder } from "@/lib/printen-day-orders"
import { printenBakeryDelta } from "@/lib/printen-pickup"
import { bakeryDayOrderLetter } from "@/lib/bakery-day-mail"
import { bakeryMailLinesForLetter } from "@/lib/bakery-mail-lines"
import {
  kockartzNachbestellungLines,
  kockartzNachbestellungReady,
  kockartzNotePath,
  tourFullyDelivered,
} from "@/lib/kockartz-nachbestellung"
import { bakeryOrderTableHtml } from "@/lib/bakery-mail-table"
import { bakerySlackCopyNeeded } from "@/lib/bakery-slack"
import { deliverBakeryLetter } from "@/lib/bakery-sent"
import { MAILBOX_MISSING } from "@/lib/mail"
import { mossDeliveriesOrderedOn } from "@/lib/moss-orders"
import { omitFromBakerOrder } from "@/lib/delivery-bakeries"
import type { DriverBakery } from "@/lib/product-photos"
import { postSlackText } from "@/lib/slack"
import { readStoredText, writeDataText } from "@/lib/stored-json"
import { localDataDir, localDataPath } from "./local-data-dir.ts"

export const BAKERY_MAIL_ORDER = ["Heidbüchel", "Kockartz", "Moss"] as const satisfies readonly DriverBakery[]

const FILE = localDataPath("bakery-mail.json")
const OBJECT = "bakery-mail.json"
const RETRY_MS = 10 * 60 * 1000
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const MAIL_HOUR = 17
const MAIL_MINUTE = 1
const MAIL_CLOCK = `${String(MAIL_HOUR).padStart(2, "0")}:${String(MAIL_MINUTE).padStart(2, "0")}`
const PRINTEN_CUTOFF_HOUR = 21
const KOCKARTZ_NOTE_FILE = "kockartz-lieferschein.jpg"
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
  ticking = true
  try {
    const sendDay = berlinDate(now)
    const store = await readStore()
    let changed = false
    const preview = MAIL_PREVIEW_TO
    if (mailDue(now)) {
      const pending: Array<{
        bakery: DriverBakery
        deliveries: string[]
        email: string
        previous: MailRun | undefined
        filled: Array<{ day: string; lines: Array<{ name: string; article: string; quantity: number }> }>
        pieces: number
        copied: boolean
        emailSettled: boolean
        emailWaiting: boolean
      }> = []
      for (const bakery of BAKERY_MAIL_ORDER) {
        const deliveries = deliveryDays(bakery, sendDay)
        if (deliveries.length === 0) continue
        const email = preview || (store.emails[bakery]?.trim() ?? "")
        const history = preview ? store.previews : store.runs
        const previous = history.find((run) => run.day === sendDay && run.bakery === bakery && run.kind !== "nachbestellung")
        const emailSettled = Boolean(previous?.at)
        const slackSettled = !bakerySlackCopyNeeded(previous)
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
        const bakeryLetter = orderLetter(bakery, pieces > 0 ? filled : sections, addDays(sendDay, 1), sendDay)
        let copied = slackSettled
        if (!preview && bakerySlackCopyNeeded({ copied })) {
          const fresh = await readStore()
          const already = fresh.runs.find(
            (run) => run.day === sendDay && run.bakery === bakery && run.kind !== "nachbestellung",
          )
          if (!bakerySlackCopyNeeded(already)) {
            copied = true
          } else {
            try {
              await postSlackText([bakeryLetter.subject, "", bakeryLetter.text].join("\n"))
              copied = true
              await rememberBakerySlackCopy(store, {
                day: sendDay,
                bakery,
                deliveries,
                previous,
                pieces,
                attemptedAt,
              })
            } catch (error) {
              console.error("[bakery mail] slack", bakery, error instanceof Error ? error.message : "failed")
            }
          }
        }
        pending.push({
          bakery,
          deliveries,
          email,
          previous,
          filled: pieces > 0 ? filled : sections,
          pieces,
          copied,
          emailSettled,
          emailWaiting,
        })
      }
      const ready = pending.filter((item) => !item.emailSettled && !item.emailWaiting && item.email)
      const attemptedAt = new Date().toISOString()
      const results = new Map<DriverBakery, { ok: true } | { ok: false; error: string }>()
      for (const item of ready) {
        const letter = bakeryDayOrderLetter(
          { bakery: item.bakery, sections: item.filled, email: item.email },
          sendDay,
          addDays(sendDay, 1),
        )
        if (!letter) continue
        const targets = preview ? { to: preview, bcc: [] as string[] } : letter
        const subject = preview ? `Test: ${letter.subject}` : letter.subject
        const sent = await deliverBakeryLetter(
          targets.to,
          subject,
          letter.text,
          letter.html,
          targets.bcc.length > 0 ? { bcc: targets.bcc } : undefined,
        )
        results.set(item.bakery, sent)
        if (!sent.ok) {
          console.error("[bakery mail] send", sent.error.replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, "[email]").slice(0, 240))
        }
      }
      for (const item of pending) {
        const included = ready.includes(item)
        const sent = results.get(item.bakery) ?? null
        const run = {
          day: sendDay,
          bakery: item.bakery,
          deliveries: item.deliveries,
          at: included ? (sent?.ok ? attemptedAt : null) : (item.previous?.at ?? null),
          error: included
            ? sent?.ok
              ? null
              : sent?.error === MAILBOX_MISSING
                ? MAILBOX_MISSING
                : "Письмо не ушло."
            : item.email
              ? (item.previous?.error ?? null)
              : "Почта не указана, письмо не уйдёт.",
          pieces: item.pieces,
          attemptedAt: included || !(item.emailWaiting || item.emailSettled) ? attemptedAt : (item.previous?.attemptedAt || attemptedAt),
          copied: item.copied,
          kind: "order",
        } satisfies MailRun
        if (preview) {
          store.previews = [run, ...store.previews.filter((row) => !(row.day === run.day && row.bakery === run.bakery))].slice(0, 90)
          const detail = sent?.ok ? "sent" : (sent && !sent.ok ? sent.error : "skipped").replace(/\s+/g, " ").slice(0, 240)
          console.log("[bakery mail] preview", item.bakery, sent?.ok ? "sent" : "failed", item.pieces, detail)
        } else {
          remember(store, run)
        }
        changed = true
      }
    }
    if (await sendKockartzNachbestellungAfterTour(store, now)) changed = true
    if (changed) await writeStore(store)
  } finally {
    ticking = false
  }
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

async function sendKockartzNachbestellungAfterTour(store: MailStore, now: Date) {
  const deliveryDay = berlinDate(now)
  const sendDay = addDays(deliveryDay, -1)
  const previous = store.runs.find(
    (run) => run.day === deliveryDay && run.bakery === "Kockartz" && run.kind === "nachbestellung",
  )
  if (previous?.at) return false
  const emailWaiting =
    previous != null && !previous.at && Date.now() - Date.parse(previous.attemptedAt) < RETRY_MS
  if (emailWaiting) return false

  const stops = await listDriverStops(deliveryDay)
  const tourClosed = tourFullyDelivered(stops)
  if (!tourClosed) return false

  const pickup = stops.find((stop) => stop.id.startsWith("pick:") && stop.bakery === "Kockartz")
  const extras = kockartzNachbestellungLines(
    (pickup?.items ?? []).filter((item) => !omitFromBakerOrder(item, "Kockartz", deliveryDay)),
  )
  const printen = await printenMailLines(deliveryDay, "Kockartz", sendDay, "nach")
  const lines = mergeMailLines([...extras, ...printen])
  const pieces = lines.reduce((sum, line) => sum + line.quantity, 0)
  const attemptedAt = new Date().toISOString()
  if (pieces === 0) {
    remember(store, {
      day: deliveryDay,
      bakery: "Kockartz",
      deliveries: [deliveryDay],
      at: attemptedAt,
      error: null,
      pieces: 0,
      attemptedAt,
      copied: true,
      kind: "nachbestellung",
    })
    return true
  }

  const notes = (await listBakeryNotes(deliveryDay)).filter((note) => note.bakery === "Kockartz")
  const last = notes.at(-1)
  const notePath = last ? kockartzNotePath(deliveryDay, last.src) : ""
  const photo = notePath ? await readBakeryNote(notePath) : null
  const ready = kockartzNachbestellungReady({
    tourClosed,
    hasPhoto: Boolean(photo && photo.byteLength > 0),
    lineCount: lines.length,
    alreadySent: Boolean(previous?.at),
  })
  if (!ready || !photo) return false

  const email = store.emails.Kockartz?.trim() ?? ""
  if (!email) {
    remember(store, {
      day: deliveryDay,
      bakery: "Kockartz",
      deliveries: [deliveryDay],
      at: null,
      error: "Почта не указана, письмо не уйдёт.",
      pieces,
      attemptedAt,
      copied: true,
      kind: "nachbestellung",
    })
    return true
  }

  const letter = nachbestellungLetter("Kockartz", [{ day: deliveryDay, lines }], sendDay)
  const sent = await deliverBakeryLetter(
    email,
    letter.subject,
    letter.text,
    letter.html,
    undefined,
    [
      {
        filename: KOCKARTZ_NOTE_FILE,
        contentType: "image/jpeg",
        bytes: photo,
      },
    ],
  )
  if (!sent.ok) {
    console.error("[bakery mail] kockartz nach", sent.error.replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, "[email]").slice(0, 240))
  }
  remember(store, {
    day: deliveryDay,
    bakery: "Kockartz",
    deliveries: [deliveryDay],
    at: sent.ok ? attemptedAt : null,
    error: sent.ok ? null : sent.error === MAILBOX_MISSING ? MAILBOX_MISSING : "Письмо не ушло.",
    pieces,
    attemptedAt,
    copied: true,
    kind: "nachbestellung",
  })
  return true
}

function mailDue(now: Date) {
  const clock = berlinClock(now)
  const hour = MAIL_PREVIEW_TO ? 14 : MAIL_HOUR
  const minute = MAIL_PREVIEW_TO ? 15 : MAIL_MINUTE
  return clock.hour > hour || (clock.hour === hour && clock.minute >= minute)
}

function deliveryDays(bakery: DriverBakery, sendDay: string) {
  if (bakery === "Moss") return mossDeliveriesOrderedOn(sendDay)
  return [addDays(sendDay, 1)]
}

async function linesFor(day: string, bakery: DriverBakery, sendDay: string) {
  const stops = await listDriverStops(day)
  const pickup = stops.find((stop) => stop.id.startsWith("pick:") && stop.bakery === bakery)
  const rolls = bakeryMailLinesForLetter(
    bakery,
    (pickup?.items ?? []).filter((item) => !omitFromBakerOrder(item, bakery, day)),
  )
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
${bakeryOrderTableHtml(section.lines)}`,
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
  const intro = "Nachbestellung für morgen. Im Anhang der Lieferschein Kockartz."
  return {
    subject: `Nachbestellung für morgen ${dottedDate(sections[0]?.day ?? "")}`,
    text: letter.text.replace("anbei unsere Bestellung.", intro),
    html: `${letter.html.replace("anbei unsere Bestellung.", intro)}<p>Lieferschein Kockartz: ${KOCKARTZ_NOTE_FILE}</p>`,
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
    return `В ${MAIL_CLOCK} уходит одно письмо с bestellungen@ за два дня до доставки. В четверг — на субботу и воскресенье, в пятницу — на понедельник и вторник. В субботу и воскресенье письма нет. Вечернее письмо Nachbestellung пекарне не уходит. Дозаказ остаётся в системе. Printen после 21:00 пекарям не отправляем. Bio Eier и Weissbrot Хайдбюхелю не отправляем. Цветы не отправляем ни одному пекарю.`
  }
  if (bakery === "Kockartz") {
    return `Каждый день в ${MAIL_CLOCK} уходит одно письмо с bestellungen@ на следующий день. Nachbestellung в Kockartz уходит после закрытия тура, с фото накладной Kockartz. Printen после 21:00 пекарям не отправляем.`
  }
  return `Каждый день в ${MAIL_CLOCK} уходит одно письмо с bestellungen@ на следующий день. Вечернее письмо Nachbestellung пекарне не уходит. Дозаказ остаётся в системе. Printen после 21:00 пекарям не отправляем. Bio Eier и Weissbrot Хайдбюхелю не отправляем. Цветы не отправляем ни одному пекарю.`
}

function statusText(bakery: DriverBakery, store: MailStore, sendDay: string, now: Date) {
  const deliveries = deliveryDays(bakery, sendDay)
  const when = deliveries.map((day) => formatDeliveryDay(day)).join(" и ")
  const run = store.runs.find((item) => item.day === sendDay && item.bakery === bakery && item.kind !== "nachbestellung")
  const main = mainStatus(bakery, store, when, run, now)
  if (bakery !== "Kockartz") return `${main} Вечернее письмо Nachbestellung пекарне не уходит.`.trim()
  const nach = store.runs.find((item) => item.day === sendDay && item.bakery === "Kockartz" && item.kind === "nachbestellung")
  if (nach?.at && !nach.error) {
    if (nach.pieces === 0) return `${main} Nachbestellung в Kockartz сегодня нет.`.trim()
    return `${main} ${formatClock(nach.at)} ушла Nachbestellung в Kockartz с фото накладной, ${nach.pieces} шт.`.trim()
  }
  if (nach?.error) return `${main} ${nach.error}`.trim()
  return `${main} Nachbestellung в Kockartz уйдёт после закрытия тура, с фото накладной.`.trim()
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

function remember(store: MailStore, run: MailRun) {
  store.runs = [run, ...store.runs.filter((item) => !(item.day === run.day && item.bakery === run.bakery && item.kind === run.kind))].slice(0, 90)
}

async function rememberBakerySlackCopy(
  store: MailStore,
  input: {
    day: string
    bakery: DriverBakery
    deliveries: string[]
    previous: MailRun | undefined
    pieces: number
    attemptedAt: string
  },
) {
  remember(store, {
    day: input.day,
    bakery: input.bakery,
    deliveries: input.deliveries,
    at: input.previous?.at ?? null,
    error: input.previous?.error ?? null,
    pieces: input.pieces,
    attemptedAt: input.attemptedAt,
    copied: true,
    kind: "order",
  })
  await writeStore(store)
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
