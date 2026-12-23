import { mkdir, writeFile } from "node:fs/promises"
import path from "node:path"

import { listB2bPortals } from "@/lib/b2b-portals"
import { deliveryUnits } from "@/lib/delivery-bakeries"
import { roundMoney } from "@/lib/invoice-math"
import { nachbestellungGebuehr } from "@/lib/nachbestellung-fee"
import { orderChangeIsLate } from "@/lib/order-changes"
import { listSubscribers } from "@/lib/subscribers"
import { localDataDir, localDataPath } from "./local-data-dir.ts"

const BUCKET = "purchase-archive"
const LOCAL_ROOT = localDataPath("purchase-archive")

export type PurchaseLine = {
  name: string
  article: string
  quantity: number
  amount: number | null
}

export type PurchaseRecord = {
  sourceKey: string
  source: "portal" | "shopify" | "delivery"
  customerId: string
  customerName: string
  customerPhone: string
  orderNumber: string
  orderedAt: string | null
  deliveryDay: string | null
  lines: PurchaseLine[]
  voided: boolean
  recordedAt: string
}

type StoredVersion = {
  at: string | null
  lines: Array<{ name: string; article: string; quantity: number }>
}

function storage() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "")
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return null
  return { url, key }
}

function headers(key: string, json = false): HeadersInit {
  return {
    authorization: `Bearer ${key}`,
    apikey: key,
    ...(json ? { "content-type": "application/json" } : {}),
  }
}

let bucketReady: Promise<boolean> | null = null

function ensureBucket(url: string, key: string) {
  if (!bucketReady) {
    bucketReady = fetch(`${url}/storage/v1/bucket`, {
      method: "POST",
      headers: headers(key, true),
      body: JSON.stringify({ id: BUCKET, name: BUCKET, public: false }),
      cache: "no-store",
    })
      .then(async (response) => {
        if (response.ok || response.status === 409) return true
        const text = await response.text().catch(() => "")
        if (/already exists|duplicate/i.test(text)) return true
        console.error("[purchase-archive] bucket", response.status)
        return false
      })
      .catch(() => false)
      .then((ok) => {
        if (!ok) bucketReady = null
        return ok
      })
  }
  return bucketReady
}

function objectPath(sourceKey: string) {
  return `${sourceKey.replaceAll(":", "-")}.json`
}

export async function keepPurchase(input: Omit<PurchaseRecord, "recordedAt">) {
  const record: PurchaseRecord = { ...input, recordedAt: new Date().toISOString() }
  const body = `${JSON.stringify(record)}\n`
  const file = path.join(LOCAL_ROOT, objectPath(record.sourceKey))
  try {
    await mkdir(path.dirname(file), { recursive: true })
    await writeFile(file, body, { flag: "wx" })
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    if (code !== "EEXIST") console.error("[purchase-archive] local")
  }

  const cfg = storage()
  if (!cfg || !(await ensureBucket(cfg.url, cfg.key))) return false
  const response = await fetch(`${cfg.url}/storage/v1/object/${BUCKET}/${objectPath(record.sourceKey)}`, {
    method: "POST",
    headers: {
      ...headers(cfg.key),
      "content-type": "application/json",
      "x-upsert": "false",
    },
    body,
    cache: "no-store",
  })
  if (response.ok || response.status === 409) return true
  const text = await response.text().catch(() => "")
  if (/already exists|duplicate/i.test(text)) return true
  console.error("[purchase-archive] remote", response.status)
  return false
}

let customers: Map<string, { name: string; phone: string }> | null = null

async function eveningGebuehr(
  subscriberId: string,
  day: string,
  versions: StoredVersion[],
) {
  const [subscribers, portals] = await Promise.all([listSubscribers(), listB2bPortals()])
  const card = subscribers.find((item) => item.id === subscriberId)
  if (!card) return 0
  return nachbestellungGebuehr({
    hasLines: versions.some((version) => version.lines.length > 0),
    late: versions.some((version) => Boolean(version.at && orderChangeIsLate(day, version.at))),
    extraDay: !card.deliveryDates.includes(day),
    portalOrder: portals.some((portal) => portal.subscriberId === subscriberId),
  })
}

async function customerOf(subscriberId: string) {
  if (!customers) {
    const rows = await listSubscribers()
    customers = new Map(rows.map((row) => [row.id, { name: row.name.trim(), phone: row.phone.trim() }]))
  }
  return customers.get(subscriberId) ?? { name: "", phone: "" }
}

function purchaseLines(
  lines: Array<{ name: string; article: string; quantity: number }>,
): PurchaseLine[] {
  return lines.flatMap((line) => {
    const name = line.name.trim()
    const quantity = line.quantity
    if (!name || !Number.isInteger(quantity) || quantity < 1) return []
    return [{ name, article: line.article?.trim() ?? "", quantity, amount: null }]
  })
}

export async function archiveEveningOrder(
  subscriberId: string,
  day: string,
  record: { versions: StoredVersion[] },
  voided: boolean,
) {
  const customer = await customerOf(subscriberId)
  const fee = await eveningGebuehr(subscriberId, day, record.versions)
  const lastVersion = record.versions.at(-1)
  for (const version of record.versions) {
    const lines = purchaseLines(version.lines)
    if (lines.length === 0) continue
    if (fee > 0 && version === lastVersion) {
      lines.push({ name: "Gebühr", article: "", quantity: 1, amount: fee })
    }
    await keepPurchase({
      sourceKey: `portal/${subscriberId}/${day}/${version.at ?? "undated"}`,
      source: "portal",
      customerId: subscriberId,
      customerName: customer.name,
      customerPhone: customer.phone,
      orderNumber: "",
      orderedAt: version.at,
      deliveryDay: day,
      lines,
      voided: false,
    })
  }
  if (!voided) return
  await keepPurchase({
    sourceKey: `portal/${subscriberId}/${day}/voided`,
    source: "portal",
    customerId: subscriberId,
    customerName: customer.name,
    customerPhone: customer.phone,
    orderNumber: "",
    orderedAt: new Date().toISOString(),
    deliveryDay: day,
    lines: [],
    voided: true,
  })
}

export async function archiveShopifyPurchase(input: {
  id: string
  shopifyOrderId: string
  orderNumber: string
  customerName: string
  customerPhone: string
  orderedAt: string | null
  deliveryDay: string | null
  lines: PurchaseLine[]
}) {
  const id = input.shopifyOrderId || input.id
  if (!id) return false
  return keepPurchase({
    sourceKey: `shopify/${id}`,
    source: "shopify",
    customerId: input.id,
    customerName: input.customerName.trim(),
    customerPhone: input.customerPhone.trim(),
    orderNumber: input.orderNumber.trim(),
    orderedAt: input.orderedAt,
    deliveryDay: input.deliveryDay,
    lines: input.lines.flatMap((line) => {
      const name = line.name.trim()
      if (!name || !Number.isInteger(line.quantity) || line.quantity < 1) return []
      const amount = typeof line.amount === "number" && Number.isFinite(line.amount) ? line.amount : null
      return [{ name, article: line.article.trim(), quantity: line.quantity, amount }]
    }),
    voided: false,
  })
}

export async function archiveStandingDelivery(input: {
  subscriberId: string
  day: string
  deliveredAt: string
  lines: Array<{ name: string; article: string; quantity: number }>
  deliveryPrice: number | null
}) {
  const customer = await customerOf(input.subscriberId)
  const lines = purchaseLines(input.lines)
  if (typeof input.deliveryPrice === "number" && Number.isFinite(input.deliveryPrice)) {
    const units = deliveryUnits(input.lines)
    lines.push({ name: "Lieferung", article: "", quantity: units, amount: roundMoney(input.deliveryPrice * units) })
  }
  if (lines.length === 0) return false
  return keepPurchase({
    sourceKey: `delivery/${input.subscriberId}/${input.day}`,
    source: "delivery",
    customerId: input.subscriberId,
    customerName: customer.name,
    customerPhone: customer.phone,
    orderNumber: "",
    orderedAt: input.deliveredAt,
    deliveryDay: input.day,
    lines,
    voided: false,
  })
}
