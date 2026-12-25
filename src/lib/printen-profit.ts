import { loadAmazonSpOrders } from "@/app/(dashboard)/amazon/orders/actions"
import { AMAZON_SELLER_LINES, AMAZON_SELLER_REPORT } from "@/lib/amazon-seller-report"
import { amazonOrdersTotal } from "@/lib/amazon-sp-order-view"
import { listAuszugReceiptLinks } from "@/lib/auszug-receipt-link-store"
import { listAuszugLines } from "@/lib/finance-auszug-store"
import { roundMoney, type Invoice } from "@/lib/invoice-math"
import { printenAccountEntries, printenAccountProfit, printenFinanceTotals } from "@/lib/printen-finance"
import { listLedgerEntries } from "@/lib/printen-ledger"
import { listReceipts } from "@/lib/receipt-store"

export type AmazonSaleLine = {
  id: string
  label: string
  party: string
  item: string
  quantity: number
  unitPrice: number
  amount: number
}

export function amazonSaleLines(_invoices: Invoice[] = []): AmazonSaleLine[] {
  return AMAZON_SELLER_LINES.map((line) => ({
    id: line.id,
    label: "Отчёт Seller",
    party: partyFromName(line.name),
    item: line.name,
    quantity: line.netQty,
    unitPrice: line.averagePrice,
    amount: line.turnover,
  }))
}

function partyFromName(name: string) {
  if (/kockartz/i.test(name)) return "Kockartz"
  if (/moss/i.test(name)) return "Moss"
  if (/heidb|хайб|хальб/i.test(name)) return "Heidbüchel"
  return "Amazon"
}

export type PrintenProfitDocument = {
  id: string
  number: string
  periodLabel: string
  customerName: string
  amount: number
}

export type PrintenProfit = {
  documents: PrintenProfitDocument[]
  amazonTurnover: number
  amazonNetSales: number
  amazonFees: number
  amazonIncome: number
  sold: number
  refunded: number
  netUnits: number
  averagePrice: number
  sales: number
  salesWithoutMoney: number
  income: number
  purchases: number
  expenses: number
  costs: number
  profit: number
  saleLines: AmazonSaleLine[]
  ordersFromCache?: boolean
}

export function printenNetProfit(input: {
  purchases: number
  expenses: number
  sales: number
  salesWithoutMoney: number
  amazonInvoices: Invoice[]
}): PrintenProfit {
  const report = AMAZON_SELLER_REPORT
  const saleLines = amazonSaleLines()
  const amazonIncome = report.netProceeds
  const income = roundMoney(amazonIncome + input.sales)
  const costs = roundMoney(input.purchases + input.expenses)
  return {
    documents: [],
    amazonTurnover: report.turnover,
    amazonNetSales: report.netSales,
    amazonFees: roundMoney(report.sellingFees + report.ads + report.returnFees),
    amazonIncome,
    sold: report.sold,
    refunded: report.refunded,
    netUnits: report.netUnits,
    averagePrice: report.averagePrice,
    sales: input.sales,
    salesWithoutMoney: input.salesWithoutMoney,
    income,
    purchases: input.purchases,
    expenses: input.expenses,
    costs,
    profit: roundMoney(income - costs),
    saleLines,
  }
}

export async function loadPrintenProfit(): Promise<PrintenProfit> {
  const totals = printenFinanceTotals(printenAccountEntries(await listAuszugLines(), await listReceipts(), await listLedgerEntries(), await listAuszugReceiptLinks()))
  const amazon = await loadAmazonSpOrders()
  const sales = amazon.ok ? amazonOrdersTotal(amazon.orders) : 0
  const profit = printenNetProfit({
    purchases: totals.purchases,
    expenses: totals.expenses,
    sales,
    salesWithoutMoney: 0,
    amazonInvoices: [],
  })
  return {
    ...profit,
    income: sales,
    costs: totals.spent,
    profit: printenAccountProfit(sales, totals.spent),
    ordersFromCache: amazon.ok ? amazon.fromCache === true : false,
  }
}
