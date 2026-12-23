import { createHash } from "node:crypto"
import { mkdir, writeFile } from "node:fs/promises"
import path from "node:path"

import { readDataText, readStoredBytes, writeDataText, writeStoredBytes } from "./stored-json.ts"
import { readHeidbuechelExpenses } from "./heidbuechel-expenses.ts"
import {
  readBankStatement,
  readBankStatementLine,
  readPurchaseInvoice,
  readPurchaseLine,
  readSupportingDocument,
  type BankStatement,
  type BankStatementLine,
  type PurchaseInvoice,
  type PurchaseLine,
  type SupportingDocument,
} from "./profit-entities.ts"
import { acceptProfitDocument, type ProfitDocumentRef } from "./profit-documents.ts"
import { parseHeidbuechelInvoiceText } from "./profit-invoice-parse.ts"
import { localDataDir, localDataPath } from "./local-data-dir.ts"

const STORE = "profit-documents.json"
const FILE = localDataPath(STORE)

export type ProfitStore = {
  documents: ProfitDocumentRef[]
  invoices: PurchaseInvoice[]
  lines: PurchaseLine[]
  receipts: SupportingDocument[]
  statements: BankStatement[]
  statementLines: BankStatementLine[]
}

const EMPTY: ProfitStore = {
  documents: [],
  invoices: [],
  lines: [],
  receipts: [],
  statements: [],
  statementLines: [],
}

export function contentHash(bytes: Uint8Array) {
  return createHash("sha256").update(bytes).digest("hex")
}

function readStore(value: unknown): ProfitStore {
  if (!value || typeof value !== "object") return { ...EMPTY }
  const row = value as Partial<ProfitStore>
  return {
    documents: Array.isArray(row.documents) ? row.documents.filter(isDocumentRef) : [],
    invoices: Array.isArray(row.invoices) ? row.invoices.flatMap((item) => readPurchaseInvoice(item) ?? []) : [],
    lines: Array.isArray(row.lines) ? row.lines.flatMap((item) => readPurchaseLine(item) ?? []) : [],
    receipts: Array.isArray(row.receipts) ? row.receipts.flatMap((item) => readSupportingDocument(item) ?? []) : [],
    statements: Array.isArray(row.statements) ? row.statements.flatMap((item) => readBankStatement(item) ?? []) : [],
    statementLines: Array.isArray(row.statementLines)
      ? row.statementLines.flatMap((item) => readBankStatementLine(item) ?? [])
      : [],
  }
}

function isDocumentRef(value: unknown): value is ProfitDocumentRef {
  if (!value || typeof value !== "object") return false
  const row = value as Partial<ProfitDocumentRef>
  return typeof row.id === "string" && typeof row.kind === "string" && typeof row.contentHash === "string"
}

export async function readProfitStore(): Promise<ProfitStore> {
  try {
    return readStore(JSON.parse(await readDataText(STORE)))
  } catch {
    return { ...EMPTY }
  }
}

async function writeProfitStore(store: ProfitStore) {
  const body = `${JSON.stringify(store, null, 2)}\n`
  const remote = await writeDataText(STORE, body)
  let local = false
  try {
    await mkdir(path.dirname(FILE), { recursive: true })
    await writeFile(FILE, body)
    local = true
  } catch {
    local = false
  }
  if (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_SERVICE_ROLE_KEY) return remote
  return remote || local
}

async function seedInvoices(): Promise<{ invoices: PurchaseInvoice[]; lines: PurchaseLine[]; documents: ProfitDocumentRef[] }> {
  let expenses: ReturnType<typeof readHeidbuechelExpenses> = []
  try {
    expenses = readHeidbuechelExpenses(JSON.parse(await readDataText("heidbuechel-expenses.json")))
  } catch {
    expenses = []
  }
  const invoices: PurchaseInvoice[] = []
  const lines: PurchaseLine[] = []
  const documents: ProfitDocumentRef[] = []
  for (const expense of expenses) {
    const invoice = readPurchaseInvoice({
      id: expense.id,
      bakery: expense.party,
      invoiceNumber: expense.invoiceNumber,
      invoiceDate: expense.invoiceDate,
      periodFrom: expense.periodFrom,
      periodTo: expense.periodTo,
      amountGross: expense.amountGross,
      goodsValue: expense.goodsValue,
      vat: expense.vat,
      vatRate: expense.vatRate,
      pdf: expense.pdf,
      priceList: expense.priceList,
    })
    if (!invoice) continue
    invoices.push(invoice)
    documents.push({
      id: invoice.id,
      kind: "purchase-invoice",
      number: invoice.invoiceNumber,
      date: invoice.invoiceDate,
      contentHash: "",
    })
    try {
      const prices = JSON.parse(await readDataText(expense.priceList.replace(/^data\//, ""))) as {
        items?: Array<{ name?: string; article?: string; sku?: string; price?: number; discountPercent?: number; quantity?: number; lineTotal?: number }>
      }
      for (const item of prices.items ?? []) {
        const line = readPurchaseLine({
          invoiceId: invoice.id,
          article: item.article ?? "",
          sku: item.sku ?? "",
          name: item.name ?? "",
          quantity: item.quantity,
          bruttopreis: item.price,
          discountPercent: item.discountPercent,
          lineTotal: item.lineTotal,
        })
        if (line) lines.push(line)
      }
    } catch {
      // The invoice header stays, and the month summary shows a missing price list.
    }
  }
  return { invoices, lines, documents }
}

export async function listProfitPurchases() {
  const [seed, store] = await Promise.all([seedInvoices(), readProfitStore()])
  const invoices = [...seed.invoices]
  const lines = [...seed.lines]
  const documents = [...seed.documents]
  for (const invoice of store.invoices) {
    if (documents.some((row) => row.kind === "purchase-invoice" && row.number === invoice.invoiceNumber && row.date === invoice.invoiceDate)) {
      continue
    }
    invoices.push(invoice)
    lines.push(...store.lines.filter((line) => line.invoiceId === invoice.id))
  }
  documents.push(...store.documents.filter((row) => !documents.some((seedRow) => seedRow.id === row.id)))
  return { invoices, lines, documents, store }
}

export async function savePurchaseInvoice(input: {
  bytes: Uint8Array
  fileName: string
  text: string
}) {
  const parsed = parseHeidbuechelInvoiceText(input.text)
  if (!parsed) return { ok: false as const, error: "Не вижу в файле накладную Heidbüchel со строками Bruttopreis." }
  const hash = contentHash(input.bytes)
  const current = await listProfitPurchases()
  const incoming: ProfitDocumentRef = {
    id: parsed.invoice.id,
    kind: "purchase-invoice",
    number: parsed.invoice.invoiceNumber,
    date: parsed.invoice.invoiceDate,
    contentHash: hash,
  }
  const accepted = acceptProfitDocument(current.documents, incoming)
  if (!accepted.ok) return accepted

  const storedName = `profit/invoices/${parsed.invoice.invoiceDate}-${parsed.invoice.invoiceNumber}-${hash.slice(0, 8)}`
  await writeStoredBytes(storedName, input.bytes, input.fileName.toLowerCase().endsWith(".pdf") ? "application/pdf" : "application/octet-stream")
  const store = await readProfitStore()
  store.documents.push(incoming)
  store.invoices.push({ ...parsed.invoice, pdf: storedName, priceList: STORE })
  store.lines.push(...parsed.lines)
  const saved = await writeProfitStore(store)
  if (!saved) return { ok: false as const, error: "Не удалось сохранить накладную." }
  return { ok: true as const, invoice: parsed.invoice, lines: parsed.lines.length }
}

export async function saveReceiptDocument(input: {
  bytes: Uint8Array
  fileName: string
  kind: SupportingDocument["kind"]
  date: string
  amount: number
  number: string
  counterparty: string
}) {
  const hash = contentHash(input.bytes)
  const store = await readProfitStore()
  const documentKind = input.kind === "fuel-receipt" ? "fuel-receipt" : input.kind === "purchase-invoice" ? "purchase-invoice" : "expense-receipt"
  const incoming: ProfitDocumentRef = {
    id: `receipt-${hash.slice(0, 12)}`,
    kind: documentKind === "purchase-invoice" ? "other" : documentKind,
    number: input.number,
    date: input.date,
    contentHash: hash,
  }
  const current = await listProfitPurchases()
  const accepted = acceptProfitDocument([...current.documents, ...store.documents], incoming)
  if (!accepted.ok) return accepted
  const receipt = readSupportingDocument({
    id: incoming.id,
    kind: input.kind,
    date: input.date,
    amount: input.amount,
    counterparty: input.counterparty,
    number: input.number,
    fileName: input.fileName,
    linkedId: "",
  })
  if (!receipt) return { ok: false as const, error: "У чека нужны дата и сумма." }
  await writeStoredBytes(`profit/receipts/${incoming.id}`, input.bytes, "application/octet-stream")
  store.documents.push(incoming)
  store.receipts.push(receipt)
  const saved = await writeProfitStore(store)
  if (!saved) return { ok: false as const, error: "Не удалось сохранить чек." }
  return { ok: true as const, receipt }
}

export async function saveBankStatement(input: {
  bytes: Uint8Array
  fileName: string
  bank: string
  account: string
  periodFrom: string
  periodTo: string
  lines: BankStatementLine[]
  inflow: number
  outflow: number
}) {
  const hash = contentHash(input.bytes)
  const store = await readProfitStore()
  const id = `auszug-${input.periodFrom}-${input.periodTo}-${hash.slice(0, 8)}`
  const incoming: ProfitDocumentRef = {
    id,
    kind: "bank-statement",
    number: "",
    date: input.periodTo,
    contentHash: hash,
    bank: input.bank,
    periodFrom: input.periodFrom,
    periodTo: input.periodTo,
  }
  const accepted = acceptProfitDocument(store.documents, incoming)
  if (!accepted.ok) return accepted
  const statement = readBankStatement({
    id,
    bank: input.bank,
    account: input.account,
    periodFrom: input.periodFrom,
    periodTo: input.periodTo,
    uploadedAt: new Date().toISOString(),
    fileName: input.fileName,
    lineCount: input.lines.length,
    inflow: input.inflow,
    outflow: input.outflow,
  })
  if (!statement || input.lines.length === 0) return { ok: false as const, error: "В выписке нет строк операций." }
  await writeStoredBytes(`profit/statements/${id}`, input.bytes, "application/octet-stream")
  store.documents.push(incoming)
  store.statements.push(statement)
  store.statementLines.push(...input.lines.map((line) => ({ ...line, statementId: id })))
  const saved = await writeProfitStore(store)
  if (!saved) return { ok: false as const, error: "Не удалось сохранить выписку." }
  return { ok: true as const, statement }
}

export async function readProfitFile(name: string) {
  return readStoredBytes(name)
}
