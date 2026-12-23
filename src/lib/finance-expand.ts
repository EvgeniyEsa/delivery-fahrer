export const FINANCE_COLUMNS = ["lieferung", "garten", "printen"] as const

export type FinanceColumnId = (typeof FINANCE_COLUMNS)[number]

export function isFinanceColumn(value: unknown): value is FinanceColumnId {
  return typeof value === "string" && (FINANCE_COLUMNS as readonly string[]).includes(value)
}

export function nextFinanceOpen(current: FinanceColumnId | null, clicked: FinanceColumnId) {
  return current === clicked ? null : clicked
}

export function financeColumnShown(open: FinanceColumnId | null, column: FinanceColumnId) {
  return open == null || open === column
}

export function financeColumnsClass(open: FinanceColumnId | null) {
  if (open) return "grid w-full min-w-0 max-w-full grid-cols-1 gap-4"
  return "grid w-full min-w-0 max-w-full gap-4 lg:grid-cols-3 lg:grid-rows-[auto_auto_auto_auto_auto_auto]"
}
