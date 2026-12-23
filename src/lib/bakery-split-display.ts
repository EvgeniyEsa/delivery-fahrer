import { receiptFileId } from "./bakery-receipt-split.ts"

export type BakerySplitDisplay = {
  broetli: number
  printen: number
}

export function bakerySplitDisplay(parts: ReadonlyArray<{ category: string; gross: number }>): BakerySplitDisplay | null {
  const broetli = sum(parts.filter((part) => part.category === "broetli"))
  const printen = sum(parts.filter((part) => part.category === "printen" || part.category === "verpackung"))
  if (broetli <= 0 || printen <= 0) return null
  return { broetli, printen }
}

export function receiptSplitDisplay<T extends { id: string; seller: string; category: string; gross: number; invoiceNumber?: string }>(
  rows: readonly T[],
  row: T,
): BakerySplitDisplay | null {
  const siblings = rows.filter((other) => sameInvoice(other, row))
  return bakerySplitDisplay(siblings)
}

function sameInvoice(
  left: { id: string; seller: string; invoiceNumber?: string },
  right: { id: string; seller: string; invoiceNumber?: string },
) {
  if (receiptFileId(left.id) === receiptFileId(right.id)) return true
  const leftNumber = (left.invoiceNumber ?? "").trim()
  const rightNumber = (right.invoiceNumber ?? "").trim()
  return Boolean(leftNumber && leftNumber === rightNumber && left.seller === right.seller)
}

function sum(parts: ReadonlyArray<{ gross: number }>) {
  return Math.round(parts.reduce((total, part) => total + part.gross, 0) * 100) / 100
}
