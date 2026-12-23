export type ProfitDocumentKind = "purchase-invoice" | "fuel-receipt" | "expense-receipt" | "bank-statement" | "other"

export type ProfitDocumentRef = {
  id: string
  kind: ProfitDocumentKind
  number: string
  date: string
  contentHash: string
  bank?: string
  periodFrom?: string
  periodTo?: string
}

export type DocumentAccept =
  | { ok: true }
  | { ok: false; duplicate: true; warning: string; existingId: string }

function clean(value: string) {
  return value.trim().toLocaleLowerCase("de-DE")
}

export function sameDocument(left: ProfitDocumentRef, right: ProfitDocumentRef) {
  if (left.kind !== right.kind) return false
  if (left.contentHash && right.contentHash && left.contentHash === right.contentHash) return true
  if (left.kind === "bank-statement") {
    return (
      Boolean(left.bank && right.bank && left.periodFrom && right.periodFrom && left.periodTo && right.periodTo) &&
      clean(left.bank ?? "") === clean(right.bank ?? "") &&
      left.periodFrom === right.periodFrom &&
      left.periodTo === right.periodTo &&
      Boolean(left.contentHash && right.contentHash && left.contentHash === right.contentHash)
    )
  }
  return Boolean(left.number && right.number && left.date && right.date && clean(left.number) === clean(right.number) && left.date === right.date)
}

export function findDuplicateDocument(existing: ProfitDocumentRef[], incoming: ProfitDocumentRef) {
  return existing.find((row) => sameDocument(row, incoming)) ?? null
}

export function acceptProfitDocument(existing: ProfitDocumentRef[], incoming: ProfitDocumentRef): DocumentAccept {
  const duplicate = findDuplicateDocument(existing, incoming)
  if (!duplicate) return { ok: true }
  const label =
    incoming.kind === "purchase-invoice"
      ? "накладная"
      : incoming.kind === "bank-statement"
        ? "выписка банка"
        : "чек"
  return {
    ok: false,
    duplicate: true,
    existingId: duplicate.id,
    warning: `Этот документ уже загружен: ${label} ${incoming.number || incoming.periodFrom || duplicate.id}. Вторая запись не создана.`,
  }
}
