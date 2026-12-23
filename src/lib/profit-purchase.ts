import { roundMoney } from "./invoice-math.ts"
import type { PurchaseInvoice, PurchaseLine, SaleLine } from "./profit-entities.ts"

export function purchaseLineCost(line: PurchaseLine) {
  if (Number.isFinite(line.lineTotal)) return roundMoney(line.lineTotal)
  const gross = roundMoney(line.quantity * line.bruttopreis)
  return roundMoney(gross * (1 - line.discountPercent / 100))
}

export function unitPurchaseCost(line: PurchaseLine) {
  if (line.quantity <= 0) return null
  return purchaseLineCost(line) / line.quantity
}

export function purchaseCostForSale(sale: SaleLine, lines: PurchaseLine[], invoices: PurchaseInvoice[]) {
  const candidates = lines.filter((line) => line.sku === sale.sku)
  if (candidates.length === 0) return null
  const covering = candidates.filter((line) => {
    const invoice = invoices.find((item) => item.id === line.invoiceId)
    return invoice && sale.deliveryDate >= invoice.periodFrom && sale.deliveryDate <= invoice.periodTo
  })
  const pool = covering.length > 0 ? covering : candidates
  const quantity = pool.reduce((sum, line) => sum + line.quantity, 0)
  const cost = pool.reduce((sum, line) => sum + purchaseLineCost(line), 0)
  if (quantity <= 0) return null
  return {
    invoiceIds: [...new Set(pool.map((line) => line.invoiceId))],
    unitCost: cost / quantity,
    amount: roundMoney((cost / quantity) * sale.quantity),
  }
}
