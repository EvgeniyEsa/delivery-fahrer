import { roundMoney } from "./invoice-math.ts"
import type {
  DeliveryCharge,
  Loss,
  NachbestellungFee,
  OperatingExpense,
  ProfitGap,
  ProfitTaxMonth,
  PurchaseInvoice,
  PurchaseLine,
  SaleLine,
} from "./profit-entities.ts"
import { saleMargin } from "./profit-margin.ts"
import type { BankReconciliation } from "./profit-bank.ts"

export type ProfitMonthSummary = {
  month: string
  goodsRevenue: number
  deliveryRevenue: number
  nachbestellungRevenue: number
  cogs: number | null
  grossProfit: number | null
  expenses: number
  taxPayable: number | null
  losses: number
  netProfit: number | null
  complete: boolean
  gaps: ProfitGap[]
  sales: SaleLine[]
  deliveries: DeliveryCharge[]
  fees: NachbestellungFee[]
  expenseRows: OperatingExpense[]
  lossRows: Loss[]
  margins: ReturnType<typeof saleMargin>[]
}

function inMonth(date: string, month: string) {
  return date.startsWith(`${month}-`)
}

export function buildProfitMonth(input: {
  month: string
  sales: SaleLine[]
  deliveries: DeliveryCharge[]
  fees: NachbestellungFee[]
  invoices: PurchaseInvoice[]
  lines: PurchaseLine[]
  expenses: OperatingExpense[]
  tax: ProfitTaxMonth | null
  losses: Loss[]
  bank: BankReconciliation
  extraGaps?: ProfitGap[]
}): ProfitMonthSummary {
  const sales = input.sales.filter((row) => inMonth(row.deliveryDate, input.month))
  const deliveries = input.deliveries.filter((row) => inMonth(row.date, input.month))
  const fees = input.fees.filter((row) => inMonth(row.deliveryDate, input.month))
  const expenseRows = input.expenses.filter((row) => inMonth(row.date, input.month))
  const lossRows = input.losses.filter((row) => inMonth(row.date, input.month))
  const gaps: ProfitGap[] = [...(input.extraGaps ?? [])]
  const margins = sales.map((sale) => saleMargin(sale, input.lines, input.invoices))

  let goodsRevenue = 0
  for (const sale of sales) {
    if (sale.amount == null) gaps.push({ kind: "sale-price", detail: `${sale.orderNumber} ${sale.name}: нет цены продажи` })
    else goodsRevenue += sale.amount
  }
  goodsRevenue = roundMoney(goodsRevenue)

  let deliveryRevenue = 0
  for (const row of deliveries) {
    if (row.amount == null) gaps.push({ kind: "delivery-price", detail: `${row.customer} ${row.date}: нет цены доставки на карточке` })
    else deliveryRevenue += row.amount
  }
  deliveryRevenue = roundMoney(deliveryRevenue)

  const nachbestellungRevenue = roundMoney(fees.reduce((sum, row) => sum + row.amount, 0))

  let cogs = 0
  let cogsComplete = sales.length > 0
  for (const margin of margins) {
    if (margin.costAmount == null) {
      cogsComplete = false
      gaps.push({ kind: "cogs", detail: `${margin.orderNumber}: ${margin.gap || "нет себестоимости"}` })
    } else cogs += margin.costAmount
  }
  if (sales.length === 0) cogsComplete = false
  const cogsValue = cogsComplete ? roundMoney(cogs) : null

  const revenue = roundMoney(goodsRevenue + deliveryRevenue + nachbestellungRevenue)
  const grossProfit = cogsValue == null ? null : roundMoney(revenue - cogsValue)
  const expenses = roundMoney(expenseRows.reduce((sum, row) => sum + row.amount, 0))
  const losses = roundMoney(lossRows.reduce((sum, row) => sum + row.amount, 0))

  if (!input.tax || input.tax.vatPayable == null) {
    gaps.push({ kind: "tax", detail: `Нет налогового среза за ${input.month}` })
  }
  if (!input.bank.uploaded) {
    gaps.push({ kind: "bank", detail: input.bank.note })
  }
  for (const row of input.bank.missing) {
    gaps.push({ kind: "missing-document", detail: `${row.date} ${row.amount.toFixed(2)} ${row.counterparty}: нет документа` })
  }

  const taxPayable = input.tax?.vatPayable ?? null
  const complete = grossProfit != null && taxPayable != null && input.bank.uploaded && gaps.every((gap) => gap.kind === "missing-document")
  const netProfit = complete && grossProfit != null && taxPayable != null ? roundMoney(grossProfit - expenses - taxPayable - losses) : null

  return {
    month: input.month,
    goodsRevenue,
    deliveryRevenue,
    nachbestellungRevenue,
    cogs: cogsValue,
    grossProfit,
    expenses,
    taxPayable,
    losses,
    netProfit,
    complete,
    gaps,
    sales,
    deliveries,
    fees,
    expenseRows,
    lossRows,
    margins,
  }
}
