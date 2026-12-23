import { deliveryUnits } from "@/lib/delivery-bakeries"
import { listDeliveryTimes } from "@/lib/delivery-log"
import { currentEveningLines, deliveryDayLines, eveningOrderKey, listEveningOrderRecords } from "@/lib/evening-orders"
import { roundMoney } from "@/lib/invoice-math"
import { nachbestellungGebuehr } from "@/lib/nachbestellung-fee"
import { orderChangeIsLate } from "@/lib/order-changes"
import { listOrdersByIds } from "@/lib/orders"
import { normalizeArticle } from "@/lib/product-article"
import { listProducts } from "@/lib/products"
import { readDriverPay } from "@/lib/driver-pay"
import { getShopifyOrderItems, refundedShopifyIds } from "@/lib/shopify"
import { readStoredText } from "@/lib/stored-json"
import { listSubscribers } from "@/lib/subscribers"
import { TAX_MONTHS } from "@/lib/tax-papers"
import { listB2bPortals } from "@/lib/b2b-portals"

import { catalogPurchaseMismatches } from "./profit-catalog-check.ts"
import { reconcileBank } from "./profit-bank.ts"
import type {
  DeliveryCharge,
  Loss,
  NachbestellungFee,
  OperatingExpense,
  ProfitGap,
  ProfitTaxMonth,
  SaleLine,
  SupportingDocument,
} from "./profit-entities.ts"
import { buildProfitMonth } from "./profit-month.ts"
import { buildProfitQuarter, PROFIT_QUARTER_2026_Q4 } from "./profit-quarter.ts"
import { listProfitPurchases, readProfitStore } from "./profit-store.ts"

type ProfitCard = {
  id: string
  name: string
  segment: "b2c" | "b2b"
  deliveryPrice: number | null
  discountPercent: number | null
  deliveryDates: string[]
  archivedAt: string | null
  products: Array<{ name: string; quantity: number; article: string }>
}

const SUB = /^sub:([^:]+):(\d{4}-\d{2}-\d{2})$/

function money(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? roundMoney(value) : null
}

function readCards(value: unknown): ProfitCard[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((row) => {
    if (!row || typeof row !== "object") return []
    const item = row as Record<string, unknown>
    if (typeof item.id !== "string" || typeof item.name !== "string") return []
    const products = Array.isArray(item.products)
      ? item.products.flatMap((product) => {
          if (!product || typeof product !== "object") return []
          const line = product as { name?: unknown; quantity?: unknown; article?: unknown }
          const name = typeof line.name === "string" ? line.name.trim() : ""
          const quantity = Number(line.quantity)
          const article = typeof line.article === "string" ? normalizeArticle(line.article) : ""
          if (!name || !Number.isInteger(quantity) || quantity < 1) return []
          return [{ name, quantity, article }]
        })
      : []
    return [{
      id: item.id,
      name: item.name,
      segment: item.segment === "b2b" ? "b2b" : "b2c",
      deliveryPrice: money(item.deliveryPrice),
      discountPercent: money(item.discountPercent),
      deliveryDates: Array.isArray(item.deliveryDates) ? item.deliveryDates.filter((day): day is string => typeof day === "string") : [],
      archivedAt: typeof item.archivedAt === "string" ? item.archivedAt : null,
      products,
    }]
  })
}

async function loadCards(): Promise<ProfitCard[]> {
  const remote = await readStoredText("subscribers.json")
  if (remote) {
    try {
      const cards = readCards(JSON.parse(remote))
      if (cards.length > 0) return cards
    } catch {
      // Fall through to the local card list.
    }
  }
  const local = await listSubscribers()
  return local.map((card) => ({
    id: card.id,
    name: card.name,
    segment: card.segment,
    deliveryPrice: card.deliveryPrice,
    discountPercent: card.discountPercent,
    deliveryDates: card.deliveryDates,
    archivedAt: card.archivedAt,
    products: card.products,
  }))
}

function catalogPrice(catalog: Array<{ sku: string; name: string; price: number | null }>, sku: string, name: string) {
  const bySku = catalog.find((product) => product.sku && product.sku === sku)
  if (bySku?.price != null) return bySku.price
  const byName = catalog.find((product) => product.name.trim().toLocaleLowerCase("de-DE") === name.trim().toLocaleLowerCase("de-DE"))
  return byName?.price ?? null
}

function taxFor(month: string): ProfitTaxMonth | null {
  const paper = TAX_MONTHS.find((item) => item.month === month)
  if (!paper) return null
  const payable = paper.lines.find((line) => line.label === "Umsatzsteuer-Zahlung")?.amount ?? null
  const output = paper.lines.find((line) => line.label === "Umsatzsteuer")?.amount ?? null
  const input = paper.lines.find((line) => line.label === "Vorsteuer")?.amount ?? null
  return {
    month,
    revenueNet: null,
    outputVat7: output,
    outputVat19: null,
    inputVat: input,
    vatPayable: payable,
  }
}

export async function loadProfitQuarter() {
  const gaps: ProfitGap[] = []
  const [purchases, store, cards, catalog, times, evening, pay, portals] = await Promise.all([
    listProfitPurchases(),
    readProfitStore(),
    loadCards(),
    listProducts().catch(() => []),
    listDeliveryTimes(),
    listEveningOrderRecords(),
    readDriverPay(),
    listB2bPortals().catch(() => []),
  ])
  if (catalog.length === 0) gaps.push({ kind: "catalog", detail: "Каталог не прочитан" })
  if (purchases.lines.length === 0) gaps.push({ kind: "invoice-lines", detail: "Нет строк закупочных накладных" })

  const portalIds = new Set(portals.map((portal) => portal.subscriberId))
  const sales: SaleLine[] = []
  const deliveries: DeliveryCharge[] = []
  const fees: NachbestellungFee[] = []
  const cardsById = new Map(cards.map((card) => [card.id, card]))

  for (const [stopId, deliveredAt] of times) {
    const match = stopId.match(SUB)
    if (!match) continue
    const date = match[2] ?? ""
    if (!PROFIT_QUARTER_2026_Q4.some((month) => date.startsWith(month))) continue
    const card = cardsById.get(match[1] ?? "")
    if (!card) {
      gaps.push({ kind: "card", detail: `${stopId}: нет карточки клиента` })
      continue
    }
    const record = evening.get(eveningOrderKey(card.id, date))
    const lines = deliveryDayLines(record ? currentEveningLines(record) : undefined, card.products)
    const discount = card.discountPercent && card.discountPercent > 0 ? card.discountPercent : 0
    for (const line of lines) {
      const sku = line.article || ""
      const price = catalogPrice(catalog, sku, line.name)
      const salePrice = price == null ? null : roundMoney(price * (1 - discount / 100))
      sales.push({
        source: card.segment === "b2b" ? "portal-b2b" : "subscription-b2c",
        orderNumber: stopId,
        customer: card.name,
        deliveryDate: date,
        sku: sku || line.name,
        name: line.name,
        quantity: line.quantity,
        salePrice,
        amount: salePrice == null ? null : roundMoney(salePrice * line.quantity),
      })
    }
    const units = deliveryUnits(lines)
    deliveries.push({
      customer: card.name,
      date,
      units,
      cardPrice: card.deliveryPrice,
      amount: card.deliveryPrice == null ? null : roundMoney(card.deliveryPrice * units),
    })
    const versions = record?.versions ?? []
    const late = versions.some((version) => Boolean(version.at && orderChangeIsLate(date, version.at)))
    const extraDay = !card.deliveryDates.includes(date)
    const fee = nachbestellungGebuehr({
      hasLines: Boolean(record && currentEveningLines(record).length > 0),
      late,
      extraDay,
      portalOrder: portalIds.has(card.id),
    })
    if (fee > 0) {
      fees.push({ customer: card.name, deliveryDate: date, late, extraDay, amount: fee })
    }
    void deliveredAt
  }

  const shopifyStops = [...times.keys()].filter((id) => !id.startsWith("sub:") && !id.startsWith("bakery:"))
  if (shopifyStops.length > 0) {
    try {
      const orders = await listOrdersByIds(shopifyStops)
      const delivered = orders.filter((order) => {
        const at = times.get(order.id)
        const day = order.deliveryDate || (at ? at.slice(0, 10) : "")
        return PROFIT_QUARTER_2026_Q4.some((month) => day.startsWith(month))
      })
      const refunded = await refundedShopifyIds(delivered.map((order) => order.shopifyOrderId).filter(Boolean)).catch(() => new Set<string>())
      const items = await getShopifyOrderItems(delivered.map((order) => order.shopifyOrderId).filter(Boolean))
      for (const order of delivered) {
        const at = times.get(order.id)
        const day = order.deliveryDate || (at ? at.slice(0, 10) : "")
        if (refunded.has(order.shopifyOrderId)) continue
        const lines = items.get(order.shopifyOrderId) ?? []
        if (lines.length === 0) {
          gaps.push({ kind: "shopify", detail: `Заказ ${order.number}: нет строк Shopify` })
          continue
        }
        for (const line of lines) {
          const price = catalogPrice(catalog, line.sku, line.name)
          sales.push({
            source: "shopify",
            orderNumber: order.number,
            customer: order.customer,
            deliveryDate: day,
            sku: line.sku || line.name,
            name: line.name,
            quantity: line.quantity,
            salePrice: price,
            amount: price == null ? null : roundMoney(price * line.quantity),
          })
        }
      }
    } catch {
      gaps.push({ kind: "shopify", detail: "Заказы Shopify за квартал не прочитаны" })
    }
  }

  const expenses: OperatingExpense[] = []
  for (const month of PROFIT_QUARTER_2026_Q4) {
    const days = Object.entries(pay.days).filter(([day]) => day.startsWith(month))
    if (days.length === 0) gaps.push({ kind: "driver", detail: `Нет закрытых смен водителя за ${month}` })
    for (const [day, settled] of days) {
      if (settled.wage != null) {
        expenses.push({ date: day, kind: "driver", amount: settled.wage, vat: null, document: "", comment: "оплата смены" })
      }
      if (settled.fuelEuro != null) {
        expenses.push({
          date: day,
          kind: "fuel",
          amount: settled.fuelEuro,
          vat: null,
          document: settled.photo ? "фото чека смены" : "",
          comment: "топливо",
        })
      }
    }
  }

  const losses: Loss[] = []
  const documents: SupportingDocument[] = [
    ...purchases.invoices.map((invoice) => ({
      id: invoice.id,
      kind: "purchase-invoice" as const,
      date: invoice.invoiceDate,
      amount: invoice.amountGross,
      counterparty: invoice.bakery,
      number: invoice.invoiceNumber,
      fileName: invoice.pdf,
      linkedId: invoice.id,
    })),
    ...store.receipts,
  ]
  const statement = store.statements.at(-1) ?? null
  const bank = reconcileBank({
    statement,
    lines: statement ? store.statementLines.filter((line) => line.statementId === statement.id) : [],
    documents,
  })

  const months = PROFIT_QUARTER_2026_Q4.map((month) =>
    buildProfitMonth({
      month,
      sales,
      deliveries,
      fees,
      invoices: purchases.invoices,
      lines: purchases.lines,
      expenses,
      tax: taxFor(month),
      losses,
      bank,
      extraGaps: gaps,
    }),
  )

  return {
    quarter: buildProfitQuarter(months),
    mismatches: catalogPurchaseMismatches(
      catalog.map((product) => ({ sku: product.sku, name: product.name, price: product.price })),
      purchases.lines,
    ),
    invoices: purchases.invoices,
    lines: purchases.lines,
    bank,
    receipts: store.receipts,
  }
}

export async function loadProfitQuarterSafe() {
  try {
    return await loadProfitQuarter()
  } catch (error) {
    const message = error instanceof Error ? error.message : "Сводка не собрана"
    return { error: message }
  }
}
