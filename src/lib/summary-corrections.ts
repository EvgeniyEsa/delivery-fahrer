import { readStoredText, writeDataText } from "@/lib/stored-json"

const OBJECT = "summary-corrections.json"

export type SummaryCorrection = {
  cells: Record<string, number>
  dates: Record<string, string>
  names: Record<string, string>
}

type Store = Record<string, SummaryCorrection>

export function summaryCellKey(day: string, columnKey: string) {
  return `${day}\t${columnKey}`
}

export function emptySummaryCorrection(): SummaryCorrection {
  return { cells: {}, dates: {}, names: {} }
}

export async function readSummaryCorrection(subscriberId: string) {
  const store = await readStore()
  return store[subscriberId] ?? emptySummaryCorrection()
}

export async function writeSummaryCorrection(subscriberId: string, correction: SummaryCorrection) {
  const store = await readStore()
  const next = { ...store }
  if (
    Object.keys(correction.cells).length === 0 &&
    Object.keys(correction.dates).length === 0 &&
    Object.keys(correction.names).length === 0
  ) {
    delete next[subscriberId]
  } else {
    next[subscriberId] = correction
  }
  return writeDataText(OBJECT, `${JSON.stringify(next)}\n`)
}

async function readStore(): Promise<Store> {
  const text = await readStoredText(OBJECT)
  if (!text) return {}
  try {
    const parsed = JSON.parse(text) as unknown
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {}
    return Object.fromEntries(
      Object.entries(parsed).flatMap(([id, value]) => {
        const correction = parseCorrection(value)
        return correction ? [[id, correction]] : []
      }),
    )
  } catch {
    return {}
  }
}

function parseCorrection(value: unknown): SummaryCorrection | null {
  if (!value || typeof value !== "object") return null
  const record = value as Partial<SummaryCorrection>
  return {
    cells: parseCells(record.cells),
    dates: parseTextMap(record.dates),
    names: parseTextMap(record.names),
  }
}

function parseCells(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {}
  return Object.fromEntries(
    Object.entries(value).flatMap(([key, item]) => {
      const quantity = typeof item === "number" ? item : Number(item)
      if (!key.includes("\t") || !Number.isInteger(quantity) || quantity < 0 || quantity > 999) return []
      return [[key, quantity]]
    }),
  )
}

function parseTextMap(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {}
  return Object.fromEntries(
    Object.entries(value).flatMap(([key, item]) => {
      if (typeof item !== "string") return []
      const text = item.trim()
      if (!key || !text || text.length > 80) return []
      return [[key, text]]
    }),
  )
}
