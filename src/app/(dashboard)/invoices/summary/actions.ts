"use server"

import { redirect } from "next/navigation"

import { replaceRemoteEveningLines, type EveningLine } from "@/lib/evening-orders"
import { requireOfficeSession } from "@/lib/office-session"
import { listProducts } from "@/lib/products"
import { readSummaryCorrection, summaryCellKey, writeSummaryCorrection } from "@/lib/summary-corrections"

export async function saveSummaryEdits(formData: FormData) {
  await requireOfficeSession()
  const subscriberId = String(formData.get("subscriberId") ?? "").trim()
  const from = String(formData.get("from") ?? "").trim()
  if (!subscriberId) redirect("/invoices/summary")

  const current = await readSummaryCorrection(subscriberId)
  const next = {
    cells: { ...current.cells },
    dates: { ...current.dates },
    names: { ...current.names },
  }

  for (const [field, raw] of formData.entries()) {
    if (typeof raw !== "string") continue
    const [kind, day, encoded = ""] = field.split("__")
    const key = encoded ? safeDecode(encoded) : ""
    if (kind === "cell" && day && key) {
      const id = summaryCellKey(day, key)
      const base = String(formData.get(`basecell__${day}__${encoded}`) ?? "").trim()
      const text = raw.trim()
      if (!text) {
        delete next.cells[id]
        continue
      }
      const quantity = Number(text)
      if (!Number.isInteger(quantity) || quantity < 0 || quantity > 999) continue
      if (String(quantity) === base) delete next.cells[id]
      else next.cells[id] = quantity
    }
    if (kind === "date" && day) {
      const base = String(formData.get(`basedate__${day}__`) ?? "").trim()
      const text = raw.trim()
      if (!text || text === base) delete next.dates[day]
      else if (/^\d{2}\.\d{2}\.\d{4}$/.test(text)) next.dates[day] = text
    }
    if (kind === "name" && key) {
      const base = String(formData.get(`basename____${encoded}`) ?? "").trim()
      const text = raw.trim()
      if (!text || text === base) delete next.names[key]
      else if (text.length <= 80) next.names[key] = text
    }
  }

  const saved = await writeSummaryCorrection(subscriberId, next)
  if (!saved) redirect(`/invoices/summary?client=${encodeURIComponent(subscriberId)}&from=${encodeURIComponent(from)}&saved=0`)
  redirect(`/invoices/summary?client=${encodeURIComponent(subscriberId)}&from=${encodeURIComponent(from)}&saved=1`)
}

export async function saveClientSlip(formData: FormData) {
  await requireOfficeSession()
  const subscriberId = String(formData.get("subscriberId") ?? "").trim()
  const returnClient = String(formData.get("returnClient") ?? subscriberId).trim()
  const day = String(formData.get("day") ?? "").trim()
  const from = String(formData.get("from") ?? "").trim()
  const back = `/invoices/summary?client=${encodeURIComponent(returnClient)}&from=${encodeURIComponent(from)}`
  if (!subscriberId || !/^\d{4}-\d{2}-\d{2}$/.test(day)) redirect(back)

  const catalog = await listProducts()
  const indexes = new Set<number>()
  for (const key of formData.keys()) {
    const match = /^name__(\d+)$/.exec(key)
    if (match?.[1]) indexes.add(Number(match[1]))
  }
  const lines: EveningLine[] = []
  for (const index of [...indexes].sort((left, right) => left - right)) {
    const name = String(formData.get(`name__${index}`) ?? "").trim()
    const article = String(formData.get(`article__${index}`) ?? "").trim()
    const quantity = Number(String(formData.get(`qty__${index}`) ?? "").trim())
    if (!name || !Number.isInteger(quantity) || quantity < 1 || quantity > 999) continue
    lines.push({ name, article: keptArticle(article || articleFromCatalog(catalog, name)), quantity })
  }
  const newName = String(formData.get("newName") ?? "").trim()
  const newQuantity = Number(String(formData.get("newQty") ?? "").trim())
  if (newName && Number.isInteger(newQuantity) && newQuantity >= 1 && newQuantity <= 999) {
    lines.push({ name: newName, article: keptArticle(articleFromCatalog(catalog, newName)), quantity: newQuantity })
  }

  const saved = await replaceRemoteEveningLines(subscriberId, day, lines, { allowEmpty: true })
  if (!saved.ok && saved.error === "empty") redirect(`${back}&saved=empty`)
  if (!saved.ok) redirect(`${back}&saved=0`)
  redirect(`${back}&saved=slip`)
}

function keptArticle(article: string) {
  return article.trim() || "—"
}

function articleFromCatalog(catalog: Awaited<ReturnType<typeof listProducts>>, name: string) {
  const needle = name.toLocaleLowerCase("de-DE")
  const hit = catalog.find((product) => product.name.trim().toLocaleLowerCase("de-DE") === needle && product.sku.trim())
  return hit?.sku.trim() ?? ""
}

function safeDecode(value: string) {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}
