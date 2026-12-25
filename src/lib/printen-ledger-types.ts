export type LedgerKind = "purchase" | "sale" | "expense" | "count"

export type LedgerEntry = {
  id: string
  kind: LedgerKind
  sort: string
  label: string
  party: string
  item: string
  quantity: number | null
  unitPrice: number | null
  amount: number
  documentId?: string | null
}

export type StockRow = {
  key: string
  party: string
  item: string
  bought: number
  sold: number
  left: number
  boughtAmount: number
}

export const LEDGER_PARTIES = ["Heidbüchel", "Moss", "Kockartz"] as const

export function hiddenPrintenKonfekt(item: string) {
  const key = item.toLocaleLowerCase("de").replaceAll("ß", "ss").replace(/[^a-z0-9]+/g, "")
  return key.includes("printenkonf") && key.includes("300")
}

export const EXPENSE_PARTIES = ["Verpackung", "Комиссия Amazon", "Реклама Amazon", "FBA", "Лицензия", "DHL", "Прочее"] as const
