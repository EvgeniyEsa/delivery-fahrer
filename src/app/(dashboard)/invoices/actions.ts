"use server"

import { refresh, revalidatePath } from "next/cache"

import { replaceRemoteEveningLines, type EveningLine } from "@/lib/evening-orders"
import { readAmazonInvoiceFile } from "@/lib/amazon-invoice-file"
import { buildInvoiceDraft, removeInvoice, saveInvoice, saveUploadedAmazonInvoice, sendMonthInvoices, sendOneInvoice, setInvoiceSentMark as saveInvoiceSentMark, updateInvoice } from "@/lib/invoices"
import { readClientMonthOrders } from "@/lib/month-orders"
import { hasOfficeSession, requireOfficeSession } from "@/lib/office-session"
import { hasPrintenSession } from "@/lib/printen-session"
import { listProducts } from "@/lib/products"
import { addSubscriberDeliveryDay, listSubscribers } from "@/lib/subscribers"

export async function prepareInvoiceDraft(input: { clientKey: string; from: string; to: string }) {
  await requireOfficeSession()
  return buildInvoiceDraft(input)
}

export async function createInvoice(input: {
  clientKey: string
  from: string
  to: string
  prices: Record<string, string>
  discountPercent: number
  customerName: string
  extras: Array<{ name: string; quantity: number; gross: string }>
  number: string
}) {
  await requireOfficeSession()
  const result = await saveInvoice(input)
  if (result.ok) {
    revalidatePath("/invoices")
    refresh()
  }
  return result
}

export async function sendMonthlyInvoices(year: number, month: number) {
  await requireOfficeSession()
  const result = await sendMonthInvoices(year, month)
  if (result.ok) {
    revalidatePath("/invoices")
    refresh()
  }
  return result
}

export async function sendSavedInvoice(id: string) {
  await requireOfficeSession()
  const result = await sendOneInvoice(id)
  if (result.ok) {
    revalidatePath("/invoices")
    refresh()
  }
  return result
}

export async function reviseInvoice(input: {
  id: string
  customerName: string
  lines: Array<{ name: string; quantity: number; gross: string; discountPercent: number }>
}) {
  await requireOfficeSession()
  const result = await updateInvoice(input)
  if (result.ok) {
    revalidatePath("/invoices")
    refresh()
  }
  return result
}

export async function loadMonthOrders(input: { clientKey: string; from: string; to: string }) {
  await requireOfficeSession()
  return readClientMonthOrders(input.clientKey, input.from, input.to)
}

export async function saveMonthOrders(input: {
  days: Array<{
    subscriberId: string
    day: string
    lines: Array<{ name: string; article: string; quantity: number }>
  }>
}) {
  await requireOfficeSession()
  if (input.days.length === 0) return { ok: true as const, changed: false }
  if (input.days.length > 400) return { ok: false as const, error: "Слишком много дней." }
  const [subscribers, catalog] = await Promise.all([listSubscribers(), listProducts()])
  const known = new Set(subscribers.filter((subscriber) => !subscriber.archivedAt).map((subscriber) => subscriber.id))
  let changed = false
  for (const day of input.days) {
    if (!known.has(day.subscriberId) || !/^\d{4}-\d{2}-\d{2}$/.test(day.day)) {
      return { ok: false as const, error: "Некорректный день заказа." }
    }
    const lines: EveningLine[] = []
    for (const line of day.lines) {
      const name = line.name.trim()
      const quantity = line.quantity
      if (!name || !Number.isInteger(quantity) || quantity < 1 || quantity > 999) continue
      const article = line.article.trim() || articleFromCatalog(catalog, name) || "—"
      lines.push({ name, article, quantity })
    }
    const card = subscribers.find((subscriber) => subscriber.id === day.subscriberId)
    if (card && !card.deliveryDates.includes(day.day)) {
      const added = await addSubscriberDeliveryDay(day.subscriberId, day.day)
      if (!added.ok) return added
    }
    const saved = await replaceRemoteEveningLines(day.subscriberId, day.day, lines, { allowEmpty: true })
    if (!saved.ok) return { ok: false as const, error: "Не удалось сохранить заказы." }
    if (saved.changed) changed = true
  }
  if (changed) {
    revalidatePath("/invoices")
    revalidatePath("/routes")
    revalidatePath("/driver")
    revalidatePath("/subscriptions")
    revalidatePath("/orders")
    revalidatePath("/bakery")
    revalidatePath("/order", "layout")
    revalidatePath("/abo", "layout")
    refresh()
  }
  return { ok: true as const, changed }
}

function articleFromCatalog(catalog: Awaited<ReturnType<typeof listProducts>>, name: string) {
  const needle = name.toLocaleLowerCase("de-DE")
  const hit = catalog.find((product) => product.name.trim().toLocaleLowerCase("de-DE") === needle && product.sku.trim())
  return hit?.sku.trim() ?? ""
}

const AMAZON_FILE_LIMIT = 8 * 1024 * 1024

export async function readAmazonInvoice(formData: FormData) {
  if (!(await canBuildInvoice())) return { ok: false as const, error: "Нужен вход." }
  const file = formData.get("invoice")
  if (!(file instanceof File) || file.size === 0) return { ok: false as const, error: "Выберите файл отчёта Amazon." }
  if (file.size > AMAZON_FILE_LIMIT) return { ok: false as const, error: "Файл больше 8 МБ." }
  const name = file.name.toLowerCase()
  if (
    !name.endsWith(".xlsx") &&
    !name.endsWith(".csv") &&
    !name.endsWith(".txt") &&
    !name.endsWith(".tsv") &&
    !name.endsWith(".pdf")
  ) {
    return { ok: false as const, error: "Нужен Excel, CSV или PDF заказа Amazon." }
  }
  return readAmazonInvoiceFile(file.name, new Uint8Array(await file.arrayBuffer()))
}

async function canBuildInvoice() {
  return (await hasOfficeSession()) || (await hasPrintenSession())
}

export async function createAmazonInvoice(input: {
  from: string
  to: string
  segment: "b2c" | "b2b"
  lines: Array<{ name: string; quantity: number; amount: number }>
  customerName?: string
  customerLines?: string[]
  issuedOn?: string
  orderNumber?: string
  number?: string
}) {
  if (!(await canBuildInvoice())) return { ok: false as const, error: "Нужен вход." }
  const office = await hasOfficeSession()
  if (office && !input.number?.trim()) return { ok: false as const, error: "Укажите номер счёта." }
  const result = await saveUploadedAmazonInvoice(office ? input : { ...input, number: undefined })
  if (result.ok) {
    revalidatePath("/invoices")
    revalidatePath("/printen/rechnung")
    refresh()
  }
  return result
}

export async function setInvoiceSentMark(id: string, sent: boolean) {
  await requireOfficeSession()
  const result = await saveInvoiceSentMark(id, sent)
  if (result.ok) {
    revalidatePath("/invoices")
    refresh()
  }
  return result
}

export async function deleteInvoice(id: string) {
  await requireOfficeSession()
  const result = await removeInvoice(id)
  if (result.ok) {
    revalidatePath("/invoices")
    refresh()
  }
  return result
}
