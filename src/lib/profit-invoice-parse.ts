import { roundMoney } from "./invoice-math.ts"
import type { PurchaseInvoice, PurchaseLine } from "./profit-entities.ts"

export type ParsedPurchaseInvoice = {
  invoice: PurchaseInvoice
  lines: PurchaseLine[]
}

const LINE = /^(.+?)(\d+)\s+(\d{4})\s+(\d+,\d{2})(\d+,\d{2})\s+(\d+)\s*%$/

function euro(value: string) {
  const parsed = Number(value.replace(",", "."))
  return Number.isFinite(parsed) ? roundMoney(parsed) : null
}

function isoFromDe(value: string) {
  const match = value.match(/^(\d{2})\.(\d{2})\.(\d{4})$/)
  if (!match) return ""
  return `${match[3]}-${match[2]}-${match[1]}`
}

export function skuFromArticle(article: string) {
  const digits = article.replace(/\D/g, "")
  if (!digits) return ""
  return `H${Number(digits)}`
}

export function parseHeidbuechelInvoiceText(raw: string): ParsedPurchaseInvoice | null {
  const text = raw.replace(/\u00a0/g, " ")
  const number = text.match(/Rechnungsnummer:\s*(\d+)/)?.[1] ?? ""
  const invoiceDate = isoFromDe(text.match(/\b(\d{2}\.\d{2}\.\d{4})\b/)?.[1] ?? "")
  const period = text.match(/Verrechnete Lieferungen\s+(\d{2}\.\d{2}\.\d{4})\s+bis\s+(\d{2}\.\d{2}\.\d{4})/)
  const goods = euro(text.match(/Warenwert\s*=\s*€\s*([\d.,]+)/)?.[1] ?? "")
  const vat = euro(text.match(/MwSt\.\s*7%\s*,\s*€\s*([\d.,]+)/)?.[1] ?? "")
  const gross = euro(text.match(/Rechnungsbetrag\s*€\s*([\d.,]+)/)?.[1] ?? "")
  if (!number || !invoiceDate || !period || goods == null || vat == null || gross == null) return null

  const id = `heidbuechel-rechnung-${number}`
  const lines: PurchaseLine[] = []
  for (const row of text.split(/\r?\n/)) {
    const match = row.trim().match(LINE)
    if (!match) continue
    const name = match[1]?.trim() ?? ""
    const quantity = Number(match[2])
    const article = match[3] ?? ""
    const lineTotal = euro(match[4] ?? "")
    const bruttopreis = euro(match[5] ?? "")
    const discountPercent = Number(match[6])
    if (!name || !Number.isInteger(quantity) || quantity < 1 || lineTotal == null || bruttopreis == null) continue
    lines.push({
      invoiceId: id,
      article,
      sku: skuFromArticle(article),
      name,
      quantity,
      bruttopreis,
      discountPercent,
      lineTotal,
    })
  }
  if (lines.length === 0) return null

  return {
    invoice: {
      id,
      bakery: "Heidbüchel",
      invoiceNumber: number,
      invoiceDate,
      periodFrom: isoFromDe(period[1] ?? ""),
      periodTo: isoFromDe(period[2] ?? ""),
      amountGross: gross,
      goodsValue: goods,
      vat,
      vatRate: 7,
      pdf: "",
      priceList: "",
    },
    lines,
  }
}
