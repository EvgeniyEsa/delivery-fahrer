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

export function receiptCardGross<T extends { id: string; seller: string; category: string; gross: number; invoiceNumber?: string }>(
  rows: readonly T[],
  row: T,
) {
  const split = receiptSplitDisplay(rows, row)
  if (!split) return row.gross
  return Math.round((split.broetli + split.printen) * 100) / 100
}

export function receiptSplitBreakdown<T extends { id: string; seller: string; category: string; gross: number; invoiceNumber?: string }>(
  rows: readonly T[],
  row: T,
) {
  const split = receiptSplitDisplay(rows, row)
  if (!split) return []
  return [
    `Brötchen ${splitMoney(split.broetli)} — доставка Brötli`,
    `Printen ${splitMoney(split.printen)} — Printen`,
  ]
}

function splitMoney(value: number) {
  return value.toFixed(2).replace(".", ",")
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
