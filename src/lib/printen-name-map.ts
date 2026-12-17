import type { StockRow } from "@/lib/printen-ledger-types"

export type PrintenName = {
  party: string
  from: string
  to: string
}

export function printenDisplayName(party: string, item: string, names: readonly PrintenName[]) {
  let current = item
  const seen = new Set<string>()
  while (!seen.has(current)) {
    seen.add(current)
    const next = names.find((row) => row.party === party && row.from === current)?.to
    if (!next || next === current) return current
    current = next
  }
  return current
}

export function applyPrintenNames(rows: StockRow[], names: readonly PrintenName[]) {
  const merged = new Map<string, StockRow>()
  for (const row of rows) {
    const item = printenDisplayName(row.party, row.item, names)
    const key = `${row.party}\u0000${item}`
    const existing = merged.get(key)
    if (!existing) {
      merged.set(key, { ...row, item })
      continue
    }
    existing.bought += row.bought
    existing.sold += row.sold
    existing.left = existing.bought - existing.sold
    existing.boughtAmount = Math.round((existing.boughtAmount + row.boughtAmount) * 100) / 100
  }
  return [...merged.values()]
}

export function rememberPrintenName(names: readonly PrintenName[], party: string, from: string, to: string) {
  const next = names.map((row) => ({ ...row }))
  const current = next.find((row) => row.party === party && row.to === from)
  if (current) current.to = to
  else {
    const source = next.find((row) => row.party === party && row.from === from)
    if (source) source.to = to
    else next.push({ party, from, to })
  }
  return next.filter((row) => row.from !== row.to)
}
