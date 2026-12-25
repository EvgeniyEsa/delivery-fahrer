import { auszugIsInvestment } from "./finance-auszug.ts"
import { financeDateInPeriod } from "./finance-quarter.ts"
import { periodYear, type FinancePeriod } from "./finance-report.ts"

export type FinanceBank = "commerzbank" | "paypal" | "first" | "revolut"
export type FinanceColumn = "lieferung" | "garten" | "printen"

export const FINANCE_BANKS: Record<FinanceBank, { label: string; column: FinanceColumn; columnLabel: string }> = {
  commerzbank: { label: "Commerzbank", column: "lieferung", columnLabel: "Brötli" },
  paypal: { label: "PayPal", column: "lieferung", columnLabel: "Brötli" },
  first: { label: "First Bank", column: "garten", columnLabel: "Gartenarbeit" },
  revolut: { label: "Revolut", column: "printen", columnLabel: "Brötli Printen" },
}

export const FINANCE_BANK_MARK: Record<FinanceBank, string> = {
  commerzbank: "/finance/commerzbank.svg",
  paypal: "/finance/paypal.svg",
  first: "/finance/first-bank.svg",
  revolut: "/finance/revolut.svg",
}

const COMMERZBANK_IBAN = "DE10390400130118440700"

export function detectFinanceBank(text: string, fileName = ""): FinanceBank | null {
  const head = `${fileName}\n${text.split(/\r?\n/).slice(0, 20).join("\n")}`
  return detectBankSample(head) ?? detectBankSample(`${fileName}\n${text}`)
}

function detectBankSample(raw: string): FinanceBank | null {
  const sample = raw.replace(/\s+/g, " ")
  const compact = sample.replace(/\s+/g, "").toUpperCase()
  if (compact.includes(COMMERZBANK_IBAN) || /commerzbank|cobadeff/i.test(sample)) return "commerzbank"
  if (/first[\s-]*bank|bank[\s-]*first|fyrst/i.test(sample)) return "first"
  if (/revolut|revolt21/i.test(sample)) return "revolut"
  if (/paypal/i.test(sample)) return "paypal"
  return null
}

export function columnForBank(bank: FinanceBank): FinanceColumn {
  return FINANCE_BANKS[bank].column
}

export function bankForColumn(column: FinanceColumn): FinanceBank {
  if (column === "garten") return "first"
  if (column === "printen") return "revolut"
  return "commerzbank"
}

export function bankFitsColumn(bank: FinanceBank, column: FinanceColumn) {
  return columnForBank(bank) === column
}

export function isFinanceBank(value: string): value is FinanceBank {
  return value === "commerzbank" || value === "paypal" || value === "first" || value === "revolut"
}

export function isFinanceColumn(value: string): value is FinanceColumn {
  return value === "lieferung" || value === "garten" || value === "printen"
}

export type BankLine = {
  date: string
  signed: number
  private?: boolean
  investment?: boolean
  counterparty?: string
  purpose?: string
  reference?: string
  bank?: FinanceBank
  column?: FinanceColumn
  printenExpense?: boolean
  broetliExpense?: boolean
  softwareExpense?: boolean
  betriebsausgabeExpense?: boolean
  storno?: boolean
  bankLabel?: string
}

export function lineColumn(line: BankLine): FinanceColumn {
  if (line.printenExpense === true && line.signed < 0) return "printen"
  if (line.broetliExpense === true && line.signed < 0) return "lieferung"
  if (line.softwareExpense === true && line.signed < 0) return "lieferung"
  if (line.column) return line.column
  if (line.bank) return columnForBank(line.bank)
  return "lieferung"
}

export function lineBank(line: BankLine): FinanceBank {
  if (line.bank) return line.bank
  return bankForColumn(lineColumn(line))
}

export function auszugMovedBankLabel(line: BankLine, shownIn: FinanceColumn) {
  if (!line.bank) return ""
  if (columnForBank(line.bank) === shownIn) return ""
  return FINANCE_BANKS[line.bank].label
}

export function auszugShownBankLabel(line: BankLine, shownIn: FinanceColumn) {
  const custom = (line.bankLabel ?? "").trim()
  if (custom) return custom
  return auszugMovedBankLabel(line, shownIn) || FINANCE_BANKS[lineBank(line)].label
}

export function auszugShownBankKey(line: BankLine, shownIn: FinanceColumn): FinanceBank | "" {
  if ((line.bankLabel ?? "").trim()) return ""
  if (line.bank && columnForBank(line.bank) !== shownIn) return line.bank
  return lineBank(line)
}

export function auszugManualBankLine(line: { bankLabel?: string }) {
  return Boolean((line.bankLabel ?? "").trim())
}

export function auszugBankTone(line: { bank?: string; bankLabel?: string }) {
  if ((line.bankLabel ?? "").trim().toLowerCase() === "amazon") return "amazon"
  if (line.bank === "commerzbank") return "commerzbank"
  return "other"
}

export function gartenTaxLines<T extends BankLine>(lines: readonly T[], year: number, period: FinancePeriod = periodYear(year)) {
  return lines.filter((line) => financeDateInPeriod(line.date, period) && lineColumn(line) === "garten" && line.private !== true)
}

export function bankBreakdown(lines: readonly BankLine[], year: number, period: FinancePeriod = periodYear(year)) {
  return (Object.keys(FINANCE_BANKS) as FinanceBank[]).map((bank) => {
    const column = columnForBank(bank)
    const rows = lines.filter((line) => financeDateInPeriod(line.date, period) && lineBank(line) === bank)
    const counted = column === "garten" ? rows.filter((line) => line.private !== true) : rows
    const business = counted.filter((line) => !auszugIsInvestment({ signed: line.signed, investment: line.investment, counterparty: line.counterparty ?? "", purpose: line.purpose ?? "", reference: line.reference }))
    const inflow = round(business.filter((line) => line.signed > 0).reduce((sum, line) => sum + line.signed, 0))
    const outflow = round(business.filter((line) => line.signed < 0).reduce((sum, line) => sum + Math.abs(line.signed), 0))
    const investment = round(counted.filter((line) => auszugIsInvestment({ signed: line.signed, investment: line.investment, counterparty: line.counterparty ?? "", purpose: line.purpose ?? "", reference: line.reference })).reduce((sum, line) => sum + line.signed, 0))
    const privateOut = round(
      rows.filter((line) => line.private === true && line.signed < 0).reduce((sum, line) => sum + Math.abs(line.signed), 0),
    )
    return {
      bank,
      label: FINANCE_BANKS[bank].label,
      column,
      columnLabel: FINANCE_BANKS[bank].columnLabel,
      inflow,
      outflow,
      investment,
      net: round(inflow - outflow),
      privateOut,
      count: counted.length,
    }
  })
}

function round(value: number) {
  return Math.round(value * 100) / 100
}
