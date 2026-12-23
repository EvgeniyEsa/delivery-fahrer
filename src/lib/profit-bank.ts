import { roundMoney } from "./invoice-math.ts"
import type {
  BankStatement,
  BankStatementLine,
  DocumentMatch,
  MissingDocument,
  SupportingDocument,
} from "./profit-entities.ts"

export const BANK_DATE_WINDOW_DAYS = 7

export type BankReconciliation = {
  uploaded: boolean
  closed: boolean
  matches: DocumentMatch[]
  missing: MissingDocument[]
  documentsWithoutPayment: SupportingDocument[]
  note: string
}

function dayNumber(iso: string) {
  const [year, month, day] = iso.split("-").map(Number)
  return Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1) / 86400000
}

function closeDate(left: string, right: string) {
  return Math.abs(dayNumber(left) - dayNumber(right)) <= BANK_DATE_WINDOW_DAYS
}

function expectedDocument(line: BankStatementLine): MissingDocument["expected"] {
  const text = `${line.counterparty} ${line.purpose}`.toLocaleLowerCase("de-DE")
  if (/heidb|moss|kockartz|rechnung|накладн/.test(text)) return "invoice"
  if (/tank|fuel|benzin|diesel|бензин|sprit/.test(text)) return "fuel-receipt"
  return "other-receipt"
}

export function parseBankStatementText(raw: string, statementId: string): BankStatementLine[] {
  const lines: BankStatementLine[] = []
  for (const [index, row] of raw.split(/\r?\n/).entries()) {
    const parts = row.split(";").map((part) => part.trim())
    if (parts.length < 2) continue
    const date = parts[0] ?? ""
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue
    const signed = Number((parts[1] ?? "").replace(/\s/g, "").replace(",", "."))
    if (!Number.isFinite(signed) || signed === 0) continue
    lines.push({
      id: `${statementId}-${index + 1}`,
      statementId,
      date,
      amount: roundMoney(Math.abs(signed)),
      direction: signed < 0 ? "out" : "in",
      counterparty: parts[2] ?? "",
      purpose: parts[3] ?? "",
      operationNumber: parts[4] ?? "",
    })
  }
  return lines
}

export function statementTotals(lines: BankStatementLine[]) {
  return {
    lineCount: lines.length,
    inflow: roundMoney(lines.filter((line) => line.direction === "in").reduce((sum, line) => sum + line.amount, 0)),
    outflow: roundMoney(lines.filter((line) => line.direction === "out").reduce((sum, line) => sum + line.amount, 0)),
  }
}

export function reconcileBank(input: {
  statement: BankStatement | null
  lines: BankStatementLine[]
  documents: SupportingDocument[]
}): BankReconciliation {
  if (!input.statement) {
    return {
      uploaded: false,
      closed: false,
      matches: [],
      missing: [],
      documentsWithoutPayment: [],
      note: "Выписка банка не загружена. Сверка не закрыта.",
    }
  }

  const used = new Set<string>()
  const matches: DocumentMatch[] = []
  const missing: MissingDocument[] = []

  for (const line of input.lines) {
    const sameAmount = input.documents.filter((document) => roundMoney(document.amount) === roundMoney(line.amount) && !used.has(document.id))
    const dated = sameAmount.find((document) => closeDate(document.date, line.date))
    if (dated) {
      used.add(dated.id)
      matches.push({
        statementLineId: line.id,
        documentId: dated.id,
        amountMatched: true,
        dateMatched: true,
        status: "matched",
      })
      continue
    }
    if (sameAmount[0]) {
      matches.push({
        statementLineId: line.id,
        documentId: sameAmount[0].id,
        amountMatched: true,
        dateMatched: false,
        status: "amount-mismatch",
      })
    } else {
      matches.push({
        statementLineId: line.id,
        documentId: null,
        amountMatched: false,
        dateMatched: false,
        status: "missing-document",
      })
    }
    missing.push({
      statementLineId: line.id,
      date: line.date,
      amount: line.amount,
      counterparty: line.counterparty,
      purpose: line.purpose,
      expected: expectedDocument(line),
    })
  }

  const documentsWithoutPayment = input.documents.filter((document) => !used.has(document.id))
  for (const document of documentsWithoutPayment) {
    matches.push({
      statementLineId: "",
      documentId: document.id,
      amountMatched: false,
      dateMatched: false,
      status: "document-without-payment",
    })
  }

  return {
    uploaded: true,
    closed: missing.length === 0 && documentsWithoutPayment.length === 0,
    matches,
    missing,
    documentsWithoutPayment,
    note: missing.length === 0 ? "У каждой операции выписки есть документ." : "Есть операции выписки без подтверждающего документа.",
  }
}
