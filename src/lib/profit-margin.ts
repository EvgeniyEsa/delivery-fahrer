import { roundMoney } from "./invoice-math.ts"
import type { PurchaseInvoice, PurchaseLine, SaleLine } from "./profit-entities.ts"
import { purchaseCostForSale } from "./profit-purchase.ts"

export type OrderMargin = {
  orderNumber: string
  saleAmount: number | null
  costAmount: number | null
  margin: number | null
  gap: string
}

export function saleMargin(sale: SaleLine, lines: PurchaseLine[], invoices: PurchaseInvoice[]): OrderMargin {
  const saleAmount = sale.salePrice == null ? null : roundMoney(sale.salePrice * sale.quantity)
  const cost = purchaseCostForSale(sale, lines, invoices)
  if (saleAmount == null) {
    return { orderNumber: sale.orderNumber, saleAmount: null, costAmount: cost?.amount ?? null, margin: null, gap: "нет цены продажи" }
  }
  if (!cost) {
    return { orderNumber: sale.orderNumber, saleAmount, costAmount: null, margin: null, gap: "нет закупочной цены" }
  }
  return {
    orderNumber: sale.orderNumber,
    saleAmount,
    costAmount: cost.amount,
    margin: roundMoney(saleAmount - cost.amount),
    gap: "",
  }
}
