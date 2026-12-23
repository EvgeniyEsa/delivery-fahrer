import { roundMoney } from "./invoice-math.ts"

export type SaleSource = "shopify" | "subscription-b2c" | "portal-b2b" | "amazon"

export type PurchaseInvoice = {
  id: string
  bakery: string
  invoiceNumber: string
  invoiceDate: string
  periodFrom: string
  periodTo: string
  amountGross: number
  goodsValue: number
  vat: number
  vatRate: number
  pdf: string
  priceList: string
}

export type PurchaseLine = {
  invoiceId: string
  article: string
  sku: string
  name: string
  quantity: number
  bruttopreis: number
  discountPercent: number
  lineTotal: number
}

export type SaleLine = {
  source: SaleSource
  orderNumber: string
  customer: string
  deliveryDate: string
  sku: string
  name: string
  quantity: number
  salePrice: number | null
  amount: number | null
}

export type DeliveryCharge = {
  customer: string
  date: string
  units: number
  cardPrice: number | null
  amount: number | null
}

export type NachbestellungFee = {
  customer: string
  deliveryDate: string
  late: boolean
  extraDay: boolean
  amount: number
}

export type OperatingExpense = {
  date: string
  kind: "driver" | "fuel" | "packaging" | "software" | "other"
  amount: number
  vat: number | null
  document: string
  comment: string
}

export type ProfitTaxMonth = {
  month: string
  revenueNet: number | null
  outputVat7: number | null
  outputVat19: number | null
  inputVat: number | null
  vatPayable: number | null
}

export type Loss = {
  date: string
  kind: "refund" | "spoilage" | "shortage" | "unpaid"
  amount: number
  reference: string
  comment: string
}

export type BankStatement = {
  id: string
  bank: string
  account: string
  periodFrom: string
  periodTo: string
  uploadedAt: string
  fileName: string
  lineCount: number
  inflow: number
  outflow: number
}

export type BankStatementLine = {
  id: string
  statementId: string
  date: string
  amount: number
  direction: "in" | "out"
  counterparty: string
  purpose: string
  operationNumber: string
}

export type SupportingDocument = {
  id: string
  kind: "purchase-invoice" | "fuel-receipt" | "expense-receipt" | "customer-invoice" | "other"
  date: string
  amount: number
  counterparty: string
  number: string
  fileName: string
  linkedId: string
}

export type DocumentMatch = {
  statementLineId: string
  documentId: string | null
  amountMatched: boolean
  dateMatched: boolean
  status: "matched" | "amount-mismatch" | "missing-document" | "document-without-payment"
}

export type MissingDocument = {
  statementLineId: string
  date: string
  amount: number
  counterparty: string
  purpose: string
  expected: "invoice" | "fuel-receipt" | "other-receipt"
}

export type ProfitGap = {
  kind: string
  detail: string
}

const ISO = /^\d{4}-\d{2}-\d{2}$/
const MONTH = /^\d{4}-\d{2}$/

function text(value: unknown) {
  return typeof value === "string" ? value.trim() : ""
}

function money(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? roundMoney(value) : null
}

function positiveInt(value: unknown) {
  return typeof value === "number" && Number.isInteger(value) && value > 0 ? value : null
}

export function readPurchaseInvoice(value: unknown): PurchaseInvoice | null {
  if (!value || typeof value !== "object") return null
  const row = value as Partial<PurchaseInvoice>
  const amountGross = money(row.amountGross)
  const goodsValue = money(row.goodsValue)
  const vat = money(row.vat)
  if (!text(row.id) || !text(row.bakery) || !text(row.invoiceNumber) || !ISO.test(text(row.invoiceDate))) return null
  if (!ISO.test(text(row.periodFrom)) || !ISO.test(text(row.periodTo))) return null
  if (amountGross == null || goodsValue == null || vat == null) return null
  if (typeof row.vatRate !== "number" || !Number.isFinite(row.vatRate)) return null
  return {
    id: text(row.id),
    bakery: text(row.bakery),
    invoiceNumber: text(row.invoiceNumber),
    invoiceDate: text(row.invoiceDate),
    periodFrom: text(row.periodFrom),
    periodTo: text(row.periodTo),
    amountGross,
    goodsValue,
    vat,
    vatRate: row.vatRate,
    pdf: text(row.pdf),
    priceList: text(row.priceList),
  }
}

export function readPurchaseLine(value: unknown): PurchaseLine | null {
  if (!value || typeof value !== "object") return null
  const row = value as Partial<PurchaseLine>
  const quantity = positiveInt(row.quantity)
  const bruttopreis = money(row.bruttopreis)
  const lineTotal = money(row.lineTotal)
  if (!text(row.invoiceId) || !text(row.article) || !text(row.sku) || !text(row.name)) return null
  if (quantity == null || bruttopreis == null || lineTotal == null) return null
  if (typeof row.discountPercent !== "number" || row.discountPercent < 0 || row.discountPercent > 100) return null
  return {
    invoiceId: text(row.invoiceId),
    article: text(row.article),
    sku: text(row.sku),
    name: text(row.name),
    quantity,
    bruttopreis,
    discountPercent: row.discountPercent,
    lineTotal,
  }
}

export function readSaleLine(value: unknown): SaleLine | null {
  if (!value || typeof value !== "object") return null
  const row = value as Partial<SaleLine>
  const sources: SaleSource[] = ["shopify", "subscription-b2c", "portal-b2b", "amazon"]
  const quantity = positiveInt(row.quantity)
  if (!sources.includes(row.source as SaleSource) || !text(row.orderNumber) || !ISO.test(text(row.deliveryDate))) return null
  if (!text(row.sku) || !text(row.name) || quantity == null) return null
  const salePrice = row.salePrice == null ? null : money(row.salePrice)
  if (row.salePrice != null && salePrice == null) return null
  return {
    source: row.source as SaleSource,
    orderNumber: text(row.orderNumber),
    customer: text(row.customer),
    deliveryDate: text(row.deliveryDate),
    sku: text(row.sku),
    name: text(row.name),
    quantity,
    salePrice,
    amount: salePrice == null ? null : roundMoney(salePrice * quantity),
  }
}

export function readDeliveryCharge(value: unknown): DeliveryCharge | null {
  if (!value || typeof value !== "object") return null
  const row = value as Partial<DeliveryCharge>
  const units = positiveInt(row.units)
  if (!text(row.customer) || !ISO.test(text(row.date)) || units == null) return null
  const cardPrice = row.cardPrice == null ? null : money(row.cardPrice)
  if (row.cardPrice != null && cardPrice == null) return null
  return {
    customer: text(row.customer),
    date: text(row.date),
    units,
    cardPrice,
    amount: cardPrice == null ? null : roundMoney(cardPrice * units),
  }
}

export function readNachbestellungFee(value: unknown): NachbestellungFee | null {
  if (!value || typeof value !== "object") return null
  const row = value as Partial<NachbestellungFee>
  const amount = money(row.amount)
  if (!text(row.customer) || !ISO.test(text(row.deliveryDate)) || amount == null) return null
  if (typeof row.late !== "boolean" || typeof row.extraDay !== "boolean") return null
  return {
    customer: text(row.customer),
    deliveryDate: text(row.deliveryDate),
    late: row.late,
    extraDay: row.extraDay,
    amount,
  }
}

export function readOperatingExpense(value: unknown): OperatingExpense | null {
  if (!value || typeof value !== "object") return null
  const row = value as Partial<OperatingExpense>
  const kinds: OperatingExpense["kind"][] = ["driver", "fuel", "packaging", "software", "other"]
  const amount = money(row.amount)
  if (!ISO.test(text(row.date)) || !kinds.includes(row.kind as OperatingExpense["kind"]) || amount == null) return null
  const vat = row.vat == null ? null : money(row.vat)
  if (row.vat != null && vat == null) return null
  return {
    date: text(row.date),
    kind: row.kind as OperatingExpense["kind"],
    amount,
    vat,
    document: text(row.document),
    comment: text(row.comment),
  }
}

export function readProfitTaxMonth(value: unknown): ProfitTaxMonth | null {
  if (!value || typeof value !== "object") return null
  const row = value as Partial<ProfitTaxMonth>
  if (!MONTH.test(text(row.month))) return null
  const fields = ["revenueNet", "outputVat7", "outputVat19", "inputVat", "vatPayable"] as const
  const next: ProfitTaxMonth = {
    month: text(row.month),
    revenueNet: null,
    outputVat7: null,
    outputVat19: null,
    inputVat: null,
    vatPayable: null,
  }
  for (const field of fields) {
    const raw = row[field]
    if (raw == null) continue
    const parsed = money(raw)
    if (parsed == null) return null
    next[field] = parsed
  }
  return next
}

export function readLoss(value: unknown): Loss | null {
  if (!value || typeof value !== "object") return null
  const row = value as Partial<Loss>
  const kinds: Loss["kind"][] = ["refund", "spoilage", "shortage", "unpaid"]
  const amount = money(row.amount)
  if (!ISO.test(text(row.date)) || !kinds.includes(row.kind as Loss["kind"]) || amount == null) return null
  return {
    date: text(row.date),
    kind: row.kind as Loss["kind"],
    amount,
    reference: text(row.reference),
    comment: text(row.comment),
  }
}

export function readBankStatement(value: unknown): BankStatement | null {
  if (!value || typeof value !== "object") return null
  const row = value as Partial<BankStatement>
  const lineCount = typeof row.lineCount === "number" && Number.isInteger(row.lineCount) && row.lineCount >= 0 ? row.lineCount : null
  const inflow = money(row.inflow)
  const outflow = money(row.outflow)
  if (!text(row.id) || !text(row.bank) || !ISO.test(text(row.periodFrom)) || !ISO.test(text(row.periodTo))) return null
  if (lineCount == null || inflow == null || outflow == null) return null
  return {
    id: text(row.id),
    bank: text(row.bank),
    account: text(row.account),
    periodFrom: text(row.periodFrom),
    periodTo: text(row.periodTo),
    uploadedAt: text(row.uploadedAt),
    fileName: text(row.fileName),
    lineCount,
    inflow,
    outflow,
  }
}

export function readBankStatementLine(value: unknown): BankStatementLine | null {
  if (!value || typeof value !== "object") return null
  const row = value as Partial<BankStatementLine>
  const amount = money(row.amount)
  if (!text(row.id) || !text(row.statementId) || !ISO.test(text(row.date)) || amount == null || amount < 0) return null
  if (row.direction !== "in" && row.direction !== "out") return null
  return {
    id: text(row.id),
    statementId: text(row.statementId),
    date: text(row.date),
    amount,
    direction: row.direction,
    counterparty: text(row.counterparty),
    purpose: text(row.purpose),
    operationNumber: text(row.operationNumber),
  }
}

export function readSupportingDocument(value: unknown): SupportingDocument | null {
  if (!value || typeof value !== "object") return null
  const row = value as Partial<SupportingDocument>
  const kinds: SupportingDocument["kind"][] = ["purchase-invoice", "fuel-receipt", "expense-receipt", "customer-invoice", "other"]
  const amount = money(row.amount)
  if (!text(row.id) || !kinds.includes(row.kind as SupportingDocument["kind"]) || !ISO.test(text(row.date)) || amount == null) return null
  return {
    id: text(row.id),
    kind: row.kind as SupportingDocument["kind"],
    date: text(row.date),
    amount,
    counterparty: text(row.counterparty),
    number: text(row.number),
    fileName: text(row.fileName),
    linkedId: text(row.linkedId),
  }
}
