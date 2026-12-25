import { createDecipheriv, createHash, randomUUID } from "node:crypto"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"

import { createClient } from "@supabase/supabase-js"

import { geocodeAddress } from "@/lib/geocode"
import { readDataText, writeDataText } from "@/lib/stored-json"

import { splitProductArticle, normalizeArticle } from "@/lib/product-article"
import { dayIsPaused, readPauses, type SubscriptionPause } from "@/lib/subscription-pause"
import type {
  SaveSubscriberResult,
  Subscriber,
  SubscriberInput,
  SubscriberProduct,
} from "@/lib/subscriber-types"
import { localDataDir, localDataPath } from "./local-data-dir.ts"

export type {
  SaveSubscriberResult,
  Subscriber,
  SubscriberInput,
  SubscriberProduct,
} from "@/lib/subscriber-types"

const COLUMNS = "id, name, phone, address, comment, created_at"
const LOCAL_FILE = localDataPath("subscribers.json")
const PUBLISHED_FILE = localDataPath("subscribers.enc")

function createSubscribersClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

  if (!url || !key) {
    throw new Error("NEXT_PUBLIC_SUPABASE_URL and a Supabase key must be set")
  }

  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

function isMissingTable(code?: string, message?: string) {
  return code === "PGRST205" || /schema cache/i.test(message ?? "")
}

function readableDatabaseError(message: string, code?: string) {
  if (code === "42501") {
    return "Supabase запретил запись абонементов. Проверьте ключ сервиса."
  }

  return message
}

function parseSubscribers(parsed: unknown): Subscriber[] {
  if (!Array.isArray(parsed)) return []
  return parsed.flatMap((row) => {
    if (!row || typeof row !== "object") return []
    const item = row as Partial<Subscriber>
    if (!item.id || !item.name) return []
    const record = item as Partial<Subscriber> & { products?: unknown; deliveryDates?: unknown }
    return [
      {
        id: String(item.id),
        name: String(item.name),
        phone: item.phone ? String(item.phone) : "",
        email: item.email ? String(item.email) : "",
        address: item.address ? String(item.address) : "",
        segment: item.segment === "b2b" ? "b2b" : "b2c",
        comment: item.comment ? String(item.comment) : "",
        products: readProducts(record.products),
        deliveryDates: readDates(record.deliveryDates),
        pauses: readPauses(record.pauses),
        deliveryPrice: readDeliveryPrice(record.deliveryPrice),
        discountPercent: readDiscountPercent(record.discountPercent),
        latitude: typeof record.latitude === "number" ? record.latitude : null,
        longitude: typeof record.longitude === "number" ? record.longitude : null,
        createdAt: item.createdAt ? String(item.createdAt) : null,
        openedAt: item.openedAt ? String(item.openedAt) : null,
        archivedAt: readArchivedAt(record.archivedAt),
      },
    ]
  })
}

async function readLocalSubscribers(): Promise<Subscriber[]> {
  try {
    return parseSubscribers(JSON.parse(await readDataText("subscribers.json")))
  } catch {
    return []
  }
}

async function readPublishedSubscribers(): Promise<Subscriber[]> {
  try {
    const secret = process.env.SESSION_SECRET
    if (!secret || secret.length < 32) return []
    const packed = Buffer.from(await readFile(PUBLISHED_FILE, "utf8"), "base64")
    const iv = packed.subarray(0, 12)
    const tag = packed.subarray(12, 28)
    const body = packed.subarray(28)
    const decipher = createDecipheriv(
      "aes-256-gcm",
      createHash("sha256").update(secret).digest(),
      iv,
    )
    decipher.setAuthTag(tag)
    const json = Buffer.concat([decipher.update(body), decipher.final()]).toString("utf8")
    return parseSubscribers(JSON.parse(json))
  } catch {
    return []
  }
}

async function writeLocalSubscribers(rows: Subscriber[]) {
  const body = `${JSON.stringify(rows, null, 2)}\n`
  let localOk = false
  try {
    await mkdir(path.dirname(LOCAL_FILE), { recursive: true })
    await writeFile(LOCAL_FILE, body)
    localOk = true
  } catch {
    localOk = false
  }
  const remoteOk = await writeDataText("subscribers.json", body)
  if (!localOk && !remoteOk) {
    throw new Error("Не удалось сохранить абонементы")
  }
  return remoteOk
}

export async function listSubscribers(options?: {
  published?: boolean
}): Promise<Subscriber[]> {
  const local = await readLocalSubscribers()
  if (local.length > 0) return local
  if (options?.published) {
    const published = await readPublishedSubscribers()
    if (published.length > 0) return published
  }

  const supabase = createSubscribersClient()
  const { data, error } = await supabase
    .from("subscribers")
    .select(COLUMNS)
    .order("created_at", { ascending: false })

  if (error) {
    if (isMissingTable(error.code, error.message)) return readLocalSubscribers()
    throw new Error(readableDatabaseError(error.message, error.code))
  }

  return (data ?? []).map((row) => ({
    id: String(row.id),
    name: row.name?.trim() || "Без имени",
    phone: row.phone?.trim() || "",
    email: "",
    address: row.address?.trim() || "",
    segment: "b2c",
    comment: row.comment?.trim() || "",
    products: [],
    deliveryDates: [],
    pauses: [],
    deliveryPrice: null,
    discountPercent: null,
    latitude: null,
    longitude: null,
    createdAt: row.created_at ?? null,
    openedAt: null,
    archivedAt: null,
  }))
}

async function insertOpenedSubscriber(
  rows: Subscriber[],
  prepared: Exclude<ReturnType<typeof prepareSubscriber>, { ok: false }>,
  segment: Subscriber["segment"] = "b2c",
): Promise<SaveSubscriberResult> {
  const openedAt = new Date().toISOString()
  rows.unshift({
    id: randomUUID(),
    name: prepared.name,
    phone: prepared.phone,
    email: prepared.email,
    address: prepared.address,
    segment,
    comment: prepared.comment,
    products: prepared.products,
    deliveryDates: prepared.deliveryDates,
    pauses: [],
    deliveryPrice: prepared.deliveryPrice,
    discountPercent: prepared.discountPercent,
    latitude: null,
    longitude: null,
    createdAt: openedAt,
    openedAt,
    archivedAt: null,
  })
  try {
    const remoteOk = await writeLocalSubscribers(rows)
    if (!remoteOk) return { ok: false, error: "Не удалось сохранить кабинет на сервере." }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Не удалось сохранить кабинет." }
  }
  return { ok: true }
}

function canGeocode(address: string) {
  return (
    /\s/.test(address) &&
    (/\b\d{5}\b/.test(address) || /\b[A-Za-zÄÖÜäöüß]{5,}\b/.test(address))
  )
}

export async function listLocatedSubscribers(): Promise<Subscriber[]> {
  const subscribers = await listSubscribers()
  const located = await Promise.all(
    subscribers.map(async (subscriber) => {
      if (subscriber.latitude !== null && subscriber.longitude !== null) return subscriber
      if (!subscriber.address || !canGeocode(subscriber.address)) return subscriber
      const point = await geocodeAddress(subscriber.address)
      return point ? { ...subscriber, ...point } : subscriber
    }),
  )

  await persistCoordinates(located)
  return located
}

async function persistCoordinates(subscribers: Subscriber[]) {
  const local = await readLocalSubscribers()
  if (local.length === 0) return

  const byId = new Map(subscribers.map((subscriber) => [subscriber.id, subscriber]))
  let changed = false
  const next = local.map((row) => {
    const located = byId.get(row.id)
    if (!located || located.latitude === null || located.longitude === null) return row
    if (row.latitude === located.latitude && row.longitude === located.longitude) return row
    changed = true
    return { ...row, latitude: located.latitude, longitude: located.longitude }
  })

  if (changed) await writeLocalSubscribers(next)
}

export async function createSubscriber(
  input: SubscriberInput,
  segment: Subscriber["segment"] = "b2c",
): Promise<SaveSubscriberResult> {
  const prepared = prepareSubscriber(input)
  if (!prepared.ok) return prepared

  const rows = await readLocalSubscribers()
  if (rows.length > 0) return insertOpenedSubscriber(rows, prepared, segment)

  const supabase = createSubscribersClient()
  const { error } = await supabase.from("subscribers").insert({
    name: prepared.name,
    phone: prepared.phone || null,
    address: prepared.address,
    comment: prepared.comment || null,
  })

  if (error) {
    if (!isMissingTable(error.code, error.message)) {
      return { ok: false, error: readableDatabaseError(error.message, error.code) }
    }
    return insertOpenedSubscriber([], prepared, segment)
  }

  return { ok: true }
}

export async function markSubscriberOpened(id: string) {
  if (!id) return false
  const rows = await readLocalSubscribers()
  const index = rows.findIndex((row) => row.id === id)
  const current = rows[index]
  if (!current) return false
  rows[index] = { ...current, openedAt: new Date().toISOString() }
  const remoteOk = await writeLocalSubscribers(rows)
  return remoteOk
}

export async function updateSubscriber(
  id: string,
  input: SubscriberInput,
): Promise<SaveSubscriberResult> {
  const prepared = prepareSubscriber(input)
  if (!prepared.ok) return prepared

  const supabase = createSubscribersClient()
  const { error } = await supabase
    .from("subscribers")
    .update({
      name: prepared.name,
      phone: prepared.phone || null,
      address: prepared.address,
      comment: prepared.comment || null,
    })
    .eq("id", id)

  if (!error) return { ok: true }
  if (!isMissingTable(error.code, error.message)) {
    return { ok: false, error: readableDatabaseError(error.message, error.code) }
  }

  const rows = await readLocalSubscribers()
  const index = rows.findIndex((row) => row.id === id)
  const current = rows[index]
  if (!current) return { ok: false, error: "Клиент не найден" }

  rows[index] = {
    ...current,
    name: prepared.name,
    phone: prepared.phone,
    email: prepared.email,
    address: prepared.address,
    comment: prepared.comment,
    products: prepared.products,
    deliveryDates: prepared.deliveryDates,
    pauses: current.pauses,
    deliveryPrice: prepared.deliveryPrice,
    discountPercent: prepared.discountPercent,
    latitude: current.address === prepared.address ? current.latitude : null,
    longitude: current.address === prepared.address ? current.longitude : null,
  }
  await writeLocalSubscribers(rows)
  return { ok: true }
}

export async function updateClientContact(
  ids: string[],
  input: { address: string; phone: string; email: string },
): Promise<SaveSubscriberResult> {
  const wanted = new Set(ids.filter(Boolean))
  if (wanted.size === 0) return { ok: false, error: "Клиент не найден" }
  const address = input.address.trim()
  if (!address) return { ok: false, error: "Укажите адрес." }

  const rows = await readLocalSubscribers()
  if (rows.length > 0) {
    let found = false
    const next = rows.map((row) => {
      if (!wanted.has(row.id) || row.archivedAt) return row
      found = true
      const addressChanged = row.address !== address
      return {
        ...row,
        address,
        phone: input.phone.trim(),
        email: input.email.trim(),
        latitude: addressChanged ? null : row.latitude,
        longitude: addressChanged ? null : row.longitude,
      }
    })
    if (!found) return { ok: false, error: "Клиент не найден" }
    try {
      const remoteOk = await writeLocalSubscribers(next)
      if (!remoteOk && process.env.NEXT_PUBLIC_SUPABASE_URL) {
        return { ok: false, error: "Не удалось сохранить адрес на сервере." }
      }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "Не удалось сохранить адрес." }
    }
  }

  try {
    const supabase = createSubscribersClient()
    for (const id of wanted) {
      const { error } = await supabase
        .from("subscribers")
        .update({
          phone: input.phone.trim() || null,
          address,
        })
        .eq("id", id)
      if (error && !isMissingTable(error.code, error.message) && rows.length === 0) {
        return { ok: false, error: readableDatabaseError(error.message, error.code) }
      }
    }
  } catch (error) {
    if (rows.length === 0) {
      return { ok: false, error: error instanceof Error ? error.message : "Не удалось сохранить адрес." }
    }
  }
  return { ok: true }
}

export async function saveSubscriberPauses(
  subscriberId: string,
  pauses: SubscriptionPause[],
): Promise<SaveSubscriberResult> {
  if (!subscriberId) return { ok: false, error: "Клиент не найден" }
  const rows = await readLocalSubscribers()
  const current = rows.find((row) => row.id === subscriberId && !row.archivedAt)
  if (!current) return { ok: false, error: "Клиент не найден" }
  const name = current.name.trim().toLocaleLowerCase("ru")
  let found = false
  const next = rows.map((row) => {
    if (row.archivedAt || row.name.trim().toLocaleLowerCase("ru") !== name) return row
    found = true
    return { ...row, pauses }
  })
  if (!found) return { ok: false, error: "Клиент не найден" }
  try {
    const remoteOk = await writeLocalSubscribers(next)
    if (!remoteOk) return { ok: false, error: "Не удалось сохранить паузу на сервере." }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Не удалось сохранить паузу." }
  }
  return { ok: true }
}

export async function deleteSubscriber(id: string): Promise<SaveSubscriberResult> {
  if (!id) return { ok: false, error: "Клиент не найден" }

  const supabase = createSubscribersClient()
  const { error } = await supabase.from("subscribers").delete().eq("id", id)

  if (error && !isMissingTable(error.code, error.message)) {
    return { ok: false, error: readableDatabaseError(error.message, error.code) }
  }

  const rows = await readLocalSubscribers()
  const next = rows.filter((row) => row.id !== id)
  if (next.length === rows.length) {
    return error ? { ok: false, error: "Клиент не найден" } : { ok: true }
  }

  await writeLocalSubscribers(next)
  return { ok: true }
}

export async function addSubscriberDeliveryDay(id: string, day: string): Promise<SaveSubscriberResult> {
  if (!id) return { ok: false, error: "Клиент не найден" }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return { ok: false, error: "Выберите дату" }

  const rows = await readLocalSubscribers()
  const index = rows.findIndex((row) => row.id === id)
  const current = rows[index]
  if (!current) return { ok: false, error: "Клиент не найден" }
  if (dayIsPaused(current.pauses, day)) return { ok: false, error: "В этот день абонемент на паузе." }
  if (current.deliveryDates.includes(day)) return { ok: false, error: "На эту дату заказ уже есть." }

  rows[index] = { ...current, deliveryDates: [...current.deliveryDates, day].sort() }
  try {
    const remoteOk = await writeLocalSubscribers(rows)
    if (!remoteOk) return { ok: false, error: "Не удалось сохранить день на сервере телефона." }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Не удалось сохранить абонементы" }
  }
  return { ok: true }
}

export async function rescheduleSubscriberDay(
  id: string,
  from: string,
  to: string | null,
): Promise<SaveSubscriberResult> {
  if (!id) return { ok: false, error: "Клиент не найден" }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from)) return { ok: false, error: "Некорректный день тура" }
  if (to !== null && !/^\d{4}-\d{2}-\d{2}$/.test(to)) {
    return { ok: false, error: "Выберите дату" }
  }
  if (to === from) return { ok: true }

  const rows = await readLocalSubscribers()
  const index = rows.findIndex((row) => row.id === id)
  const current = rows[index]
  if (!current) return { ok: false, error: "Клиент не найден" }

  const dates = new Set(current.deliveryDates)
  dates.delete(from)
  if (to) dates.add(to)
  rows[index] = { ...current, deliveryDates: [...dates].sort() }
  try {
    const remoteOk = await writeLocalSubscribers(rows)
    if (!remoteOk) {
      return { ok: false, error: "Не удалось сохранить день на сервере телефона." }
    }
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Не удалось сохранить абонементы",
    }
  }
  return { ok: true }
}

export async function setSubscriberArchived(
  id: string,
  archived: boolean,
): Promise<SaveSubscriberResult> {
  if (!id) return { ok: false, error: "Клиент не найден" }

  const rows = await readLocalSubscribers()
  const index = rows.findIndex((row) => row.id === id)
  const current = rows[index]
  if (!current) return { ok: false, error: "Клиент не найден" }

  rows[index] = {
    ...current,
    archivedAt: archived ? (current.archivedAt ?? new Date().toISOString()) : null,
  }
  await writeLocalSubscribers(rows)
  return { ok: true }
}

function prepareSubscriber(input: SubscriberInput) {
  const name = input.name.trim()
  const address = input.address.trim()
  const phone = input.phone.trim()
  const email = normalizeEmail(input.email)
  if (email == null) return { ok: false as const, error: "Укажите почту целиком, с @ и доменом." }
  const comment = input.comment.trim()

  if (!name) return { ok: false as const, error: "Укажите имя клиента" }
  if (!address) return { ok: false as const, error: "Укажите адрес" }

  const products = normalizeProducts(input.products)
  if (!products.ok) return products

  return {
    ok: true as const,
    name,
    phone,
    email,
    address,
    comment,
    products: products.products,
    deliveryDates: normalizeDates(input.deliveryDates),
    deliveryPrice: normalizeDeliveryPrice(input.deliveryPrice),
    discountPercent: normalizeDiscountPercent(input.discountPercent),
  }
}

function normalizeEmail(value: string) {
  const email = value.trim()
  if (!email) return ""
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null
  return email
}

function readArchivedAt(value: unknown) {
  return typeof value === "string" && value.trim() ? value : null
}

function readDeliveryPrice(value: unknown) {
  return normalizeDeliveryPrice(typeof value === "number" ? value : null)
}

function normalizeDeliveryPrice(value: number | null) {
  if (value === null || value === undefined) return null
  if (!Number.isFinite(value) || value < 0) return null
  return Math.round(value * 100) / 100
}

function readDiscountPercent(value: unknown) {
  return normalizeDiscountPercent(typeof value === "number" ? value : null)
}

function normalizeDiscountPercent(value: number | null) {
  if (value === null || value === undefined) return null
  if (!Number.isFinite(value) || value <= 0 || value > 100) return null
  return Math.round(value * 100) / 100
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

function readProducts(value: unknown): SubscriberProduct[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((row) => {
    if (!row || typeof row !== "object") return []
    const item = row as { name?: unknown; quantity?: unknown; article?: unknown }
    const rawName = typeof item.name === "string" ? item.name.trim() : ""
    const storedArticle = typeof item.article === "string" ? item.article.trim() : ""
    const split = storedArticle
      ? { name: rawName, article: normalizeArticle(storedArticle) }
      : splitProductArticle(rawName)
    const name = split.name || rawName
    const quantity = Number(item.quantity)
    if (!name || !Number.isInteger(quantity) || quantity < 1) return []
    return [{ name, quantity, article: split.article }]
  })
}

function readDates(value: unknown) {
  if (!Array.isArray(value)) return []
  return [
    ...new Set(
      value.filter((date): date is string => typeof date === "string" && ISO_DATE.test(date)),
    ),
  ].sort()
}

function normalizeProducts(
  products: SubscriberProduct[],
): { ok: true; products: SubscriberProduct[] } | { ok: false; error: string } {
  const normalized: SubscriberProduct[] = []

  for (const product of products) {
    const quantity = Number(product.quantity)
    const split = product.article?.trim()
      ? { name: product.name.trim(), article: normalizeArticle(product.article) }
      : splitProductArticle(product.name)
    const name = split.name || product.name.trim()
    if (!name) continue
    if (!Number.isInteger(quantity) || quantity < 1) {
      return { ok: false, error: "Количество товара должно быть целым числом от 1" }
    }
    normalized.push({ name, quantity, article: split.article })
  }

  return { ok: true, products: normalized }
}

function normalizeDates(dates: string[]) {
  return readDates(dates)
}
