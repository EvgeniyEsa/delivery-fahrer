export type BakeryReceiptSplit = {
  broetli: number
  printen: number
  verpackung: number
}

const PRINTEN_LINE = /printe|spekulatius|m[oö]ppchen|moppen|printen\s*\/\s*kekse|mandel-nougat|holzkiste/i
const BOX_LINE = /verpackung|folding\s+box|упаковк/i
const BUN_LINE = /br[oö]tchen|croissant|baguette|m[uü]rbchen|r[oö]ggelchen|kaiser|feinb[aä]ckerei|\bbrot\b|булоч/i

export function splitBakeryReceipt(text: string, total: number | null): BakeryReceiptSplit | null {
  const lines = bakeryLines(text)
  const grouped = groupTotals(text)
  let printen = sum(lines.filter((line) => line.kind === "printen"))
  let broetli = sum(lines.filter((line) => line.kind === "broetli"))
  let verpackung = sum(lines.filter((line) => line.kind === "verpackung"))
  if (printen === 0 && grouped.printen > 0) printen = grouped.printen
  if (broetli === 0 && grouped.broetli > 0 && lines.length === 0) broetli = grouped.broetli
  const parts = roundMoney(printen + broetli + verpackung)
  if (parts <= 0) {
    if (total && total > 0 && bunDocument(text) && !PRINTEN_LINE.test(text)) {
      return { broetli: roundMoney(total), printen: 0, verpackung: 0 }
    }
    if (total && total > 0 && PRINTEN_LINE.test(text) && !BUN_LINE.test(text) && !BOX_LINE.test(text)) {
      return { broetli: 0, printen: roundMoney(total), verpackung: 0 }
    }
    if (total && total > 0 && BOX_LINE.test(text) && !PRINTEN_LINE.test(text) && !BUN_LINE.test(text)) {
      return { broetli: 0, printen: 0, verpackung: roundMoney(total) }
    }
    return null
  }
  const gross = grossParts({ broetli, printen, verpackung }, parts, total)
  if (gross.broetli > 0 && gross.printen === 0 && gross.verpackung === 0 && total && total > 0 && Math.abs(gross.broetli - total) > 0.05) {
    return { broetli: roundMoney(total), printen: 0, verpackung: 0 }
  }
  if (gross.printen > 0 && gross.broetli === 0 && gross.verpackung === 0 && total && total > 0 && Math.abs(gross.printen - total) > 0.05) {
    return { broetli: 0, printen: roundMoney(total), verpackung: 0 }
  }
  return gross
}

export function storedReceiptAlreadySplit(
  row: { category: string; gross: number },
  parts: ReadonlyArray<{ category: string; gross: number }>,
) {
  return parts.some((part) => part.category === row.category && Math.abs(part.gross - row.gross) <= 0.02)
}

export function receiptFileId(id: string) {
  return id.split(":")[0] ?? id
}

export function collapseSplitReceipts<T extends { id: string; date: string; seller: string; category: string; gross: number; fileName?: string; invoiceNumber?: string }>(
  rows: readonly T[],
) {
  const kept: T[] = []
  for (const row of rows) {
    const same = kept.find(
      (other) =>
        other.date === row.date &&
        other.seller === row.seller &&
        other.category === row.category &&
        Math.abs(other.gross - row.gross) <= 0.02 &&
        sameDocument(other, row),
    )
    if (!same) kept.push(row)
  }
  return kept
}

function sameDocument(
  left: { id: string; fileName?: string; invoiceNumber?: string },
  right: { id: string; fileName?: string; invoiceNumber?: string },
) {
  const leftNumber = (left.invoiceNumber ?? "").trim()
  const rightNumber = (right.invoiceNumber ?? "").trim()
  if (leftNumber && rightNumber) return leftNumber === rightNumber
  if (left.fileName && right.fileName) return left.fileName === right.fileName
  return receiptFileId(left.id) === receiptFileId(right.id)
}

export function bakeryReceiptParts(split: BakeryReceiptSplit) {
  return (
    [
      split.broetli > 0 ? { category: "broetli" as const, gross: split.broetli } : null,
      split.printen > 0 ? { category: "printen" as const, gross: split.printen } : null,
      split.verpackung > 0 ? { category: "verpackung" as const, gross: split.verpackung } : null,
    ] as const
  ).filter((part) => part != null)
}

function bakeryLines(text: string) {
  const found: Array<{ kind: "broetli" | "printen" | "verpackung"; amount: number }> = []
  const printenOnly = PRINTEN_LINE.test(text) && !BUN_LINE.test(text)
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\s+/g, " ").trim()
    const amount = lineAmount(line)
    if (amount == null) continue
    if (PRINTEN_LINE.test(line) && !/^printen\/kekse\b/i.test(line)) found.push({ kind: "printen", amount })
    else if (BOX_LINE.test(line)) found.push({ kind: "verpackung", amount })
    else if (printenOnly) found.push({ kind: "printen", amount })
    else found.push({ kind: "broetli", amount })
  }
  return found
}

function lineAmount(line: string) {
  if (/rechnungsbetrag|warenwert|mwst|summe:|übertrag|iban|lieferwert|artikelgruppe/i.test(line)) return null
  const moss = line.match(/^\d{1,6}\s+.+?\s+\d{1,4}\s+\d{1,4}\s+\d+[.,]\d{2}\s+(\d+[.,]\d{2})(?:\s+\d+\s*%)?$/)
  if (moss) return money(moss[1])
  const discounted = line.match(/^\d{1,4}\s+.+?\s+\d{2,6}\s+\d+[.,]\d{2}\s+\d{1,2}\s*%\s+(\d+[.,]\d{2})$/)
  if (discounted) return money(discounted[1])
  const heidbuechel = line.match(/^\d{1,6}\s+.+?\s+\d{3,6}\s+\d+[.,]\d{2}\s+(?:\d\)\s+)?(?:\d{1,2}\s*%\s+)?(\d+[.,]\d{2})$/)
  if (heidbuechel) return money(heidbuechel[1])
  const named = line.match(/^(?:.+?\s+)?(?:printen|m[oö]ppchen|moppen).+?\s+\d{1,4}\s+\d+[.,]\d{2}\s+(\d+[.,]\d{2})$/i)
  if (named) return money(named[1])
  return null
}

function groupTotals(text: string) {
  const printen = text.match(/Printen\/Kekse\s+(\d+[.,]\d{2})/i)
  return { printen: printen ? money(printen[1]) ?? 0 : 0, broetli: 0 }
}

function grossParts(split: BakeryReceiptSplit, parts: number, total: number | null): BakeryReceiptSplit {
  if (!total || total <= 0) return mapRound(split)
  if (Math.abs(parts - total) <= 0.05) return mapRound(split)
  const grossed = roundMoney(parts * 1.07)
  if (Math.abs(grossed - total) <= 0.06) {
    return {
      broetli: roundMoney(split.broetli * 1.07),
      printen: roundMoney(split.printen * 1.07),
      verpackung: roundMoney(split.verpackung * 1.07),
    }
  }
  return mapRound(split)
}

function bunDocument(text: string) {
  return BUN_LINE.test(text)
}

function sum(lines: Array<{ amount: number }>) {
  return roundMoney(lines.reduce((total, line) => total + line.amount, 0))
}

function mapRound(split: BakeryReceiptSplit): BakeryReceiptSplit {
  return { broetli: roundMoney(split.broetli), printen: roundMoney(split.printen), verpackung: roundMoney(split.verpackung) }
}

function money(value: string) {
  const amount = Number(value.replace(",", "."))
  return Number.isFinite(amount) && amount > 0 ? roundMoney(amount) : null
}

function roundMoney(value: number) {
  return Math.round(value * 100) / 100
}
