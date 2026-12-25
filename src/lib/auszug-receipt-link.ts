import type { AuszugLineMatch, AuszugReceipt, AuszugReceiptMatch } from "./finance-auszug.ts"

export type AuszugReceiptLinks = Record<string, string>

export function auszugAmountMatches(lineAmount: number, documentAmount: number) {
  return Math.round(Math.abs(lineAmount) * 100) === Math.round(Math.abs(documentAmount) * 100)
}

export function applyManualAuszugLinks(
  matched: { lines: AuszugLineMatch[]; receipts: AuszugReceiptMatch[] },
  links: AuszugReceiptLinks,
  receipts: readonly AuszugReceipt[],
) {
  const receiptById = new Map(receipts.map((receipt) => [receipt.id, receipt]))
  const lines = matched.lines.map((line) => {
    const receiptId = links[line.id]
    const receipt = receiptId ? receiptById.get(receiptId) ?? receiptById.get(receiptId.split(":")[0] ?? "") : undefined
    if (!receipt) return line
    return {
      ...line,
      status: "matched" as const,
      receiptId: receipt.id,
      note: `Совпадает: ${receipt.seller || "чек"} ${formatLinkMoney(receipt.gross)}`,
    }
  })
  const linkedLines = new Map(lines.filter((line) => links[line.id] && line.status === "matched").map((line) => [line.receiptId, line]))
  const receiptMatches = matched.receipts.map((receipt) => {
    const line = linkedLines.get(receipt.receiptId)
    if (!line) return receipt
    return {
      receiptId: receipt.receiptId,
      status: "matched" as const,
      lineId: line.id,
      note: `Совпадает с проводкой ${dotted(line.date)}, ${formatLinkMoney(line.signed)}`,
      bank: line.bank,
    }
  })
  return { lines, receipts: receiptMatches }
}

export function dropAuszugReceiptLinks(links: AuszugReceiptLinks, receiptIds: readonly string[]) {
  const gone = new Set(receiptIds.flatMap((id) => [id, id.split(":")[0] ?? id]))
  return Object.fromEntries(Object.entries(links).filter(([, receiptId]) => !gone.has(receiptId) && !gone.has(receiptId.split(":")[0] ?? receiptId)))
}

function formatLinkMoney(value: number) {
  return `${value.toFixed(2).replace(".", ",")} €`
}

function dotted(iso: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  return match ? `${match[3]}.${match[2]}.${match[1]}` : iso
}
