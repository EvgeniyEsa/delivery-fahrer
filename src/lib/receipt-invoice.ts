import { getDocumentProxy } from "unpdf"

import type { ReceiptGuess } from "./receipt-sort.ts"

export type InvoiceFacts = {
  seller: string
  amount: number
  date: string | null
}

export function parseEmbeddedInvoice(xml: string): InvoiceFacts | null {
  if (!xml.includes("SellerTradeParty")) return null
  const seller = knownSeller(firstName(block(xml, "SellerTradeParty")))
  const amount = money(tagValue(xml, "DuePayableAmount") ?? tagValue(xml, "GrandTotalAmount"))
  if (!seller || amount == null) return null
  return { seller, amount, date: issueDate(xml) }
}

export async function readEmbeddedInvoice(bytes: Uint8Array): Promise<InvoiceFacts | null> {
  try {
    const pdf = await getDocumentProxy(bytes.slice())
    const attachments = await pdf.getAttachments()
    if (!attachments) return null
    for (const [name, item] of attachments) {
      if (!isInvoiceXml(name) && !isInvoiceXml(item.filename) && !isInvoiceXml(item.rawFilename)) continue
      const content = item.content ?? (await pdf.getAttachmentContent(name))
      if (!content) continue
      const facts = parseEmbeddedInvoice(new TextDecoder().decode(content))
      if (facts) return facts
    }
    return null
  } catch {
    return null
  }
}

export function applyInvoiceFacts(guess: ReceiptGuess, facts: InvoiceFacts | null): ReceiptGuess {
  if (!facts) return guess
  return {
    ...guess,
    seller: facts.seller,
    amount: facts.amount,
    date: facts.date ?? guess.date,
  }
}

function isInvoiceXml(name: string | undefined) {
  return Boolean(name && /\.xml$/i.test(name))
}

function block(xml: string, name: string) {
  const match = xml.match(new RegExp(`<ram:${name}>([\\s\\S]*?)</ram:${name}>`))
  return match?.[1] ?? ""
}

function firstName(xml: string) {
  return tagValue(xml, "Name")?.trim() ?? ""
}

function tagValue(xml: string, name: string) {
  const match = xml.match(new RegExp(`<ram:${name}(?:\\s[^>]*)?>([^<]+)</ram:${name}>`))
  return match?.[1]?.trim() ?? null
}

function issueDate(xml: string) {
  const raw = xml.match(/<udt:DateTimeString\b[^>]*>(\d{8})<\/udt:DateTimeString>/)?.[1]
  if (!raw) return null
  const iso = `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}`
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso : null
}

function money(value: string | null) {
  if (!value) return null
  const amount = Math.round(Number(value.replace(",", ".")) * 100) / 100
  return Number.isFinite(amount) && amount > 0 && amount <= 100000 ? amount : null
}

function knownSeller(name: string) {
  const folded = name.toLocaleLowerCase("de-DE")
  if (/heidb/.test(folded)) return "Heidbüchel"
  if (/kockartz/.test(folded)) return "Kockartz"
  if (/\bmoss\b/.test(folded)) return "Moss"
  return name.slice(0, 80)
}
