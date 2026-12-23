import { mkdir, writeFile } from "node:fs/promises"
import path from "node:path"

import { previewName } from "@/lib/data-scope"
import { readDataText, writeDataText } from "@/lib/stored-json"
import { localDataDir, localDataPath } from "./local-data-dir.ts"

const FILE = localDataPath("driver-corrections.json")

export type DriverCorrection = {
  quantity: number
  name: string
  at?: string
}

export type StopCorrections = Record<string, DriverCorrection>
export type DayCorrections = Record<string, StopCorrections>

type Store = Record<string, DayCorrections>

export function driverItemKey(
  item: { bakery: string; article: string; name: string; addition?: boolean },
  index: number,
) {
  return `${item.bakery}|${item.article}|${item.name}|${item.addition ? "add" : "main"}|${index}`
}

export type SlipChange = {
  side: "main" | "add"
  name: string
  from: number
  to: number
  nextName: string
}

export function slipChanges(
  rows: StopCorrections | undefined,
  lines: Array<{ name: string; quantity: number }>,
  side: "main" | "add",
): SlipChange[] {
  if (!rows) return []
  const used = new Set<number>()
  const changes: SlipChange[] = []
  for (const [key, correction] of Object.entries(rows)) {
    const parsed = parseItemKey(key)
    if (!parsed || parsed.side !== side) continue
    const index = lines.findIndex((line, lineIndex) => !used.has(lineIndex) && line.name === parsed.name)
    if (index < 0) continue
    const line = lines[index]
    const nextName = correction.name && correction.name !== line.name ? correction.name : ""
    if (correction.quantity === line.quantity && !nextName) continue
    used.add(index)
    changes.push({
      side,
      name: line.name,
      from: line.quantity,
      to: correction.quantity,
      nextName,
    })
  }
  return changes
}

function parseItemKey(key: string): { side: "main" | "add"; name: string } | null {
  const parts = key.split("|")
  if (parts.length < 5) return null
  const index = parts.at(-1) ?? ""
  const side = parts.at(-2)
  if ((side !== "main" && side !== "add") || !/^\d+$/.test(index)) return null
  const name = parts.slice(2, -2).join("|")
  if (!name) return null
  return { side, name }
}

export function driverItemParts(key: string) {
  return parseItemKey(key)
}

function correctionsName() {
  return previewName("driver-corrections.json")
}

async function loadCorrections(): Promise<Store> {
  try {
    return parseStore(JSON.parse(await readDataText(correctionsName())))
  } catch {
    if (correctionsName() === "driver-corrections.json") return {}
  }
  try {
    return parseStore(JSON.parse(await readDataText("driver-corrections.json")))
  } catch {
    return {}
  }
}

export async function readAllDriverCorrections(): Promise<Record<string, DayCorrections>> {
  return loadCorrections()
}

export async function readDriverCorrections(day: string): Promise<DayCorrections> {
  if (!isDay(day)) return {}
  try {
    const store = await loadCorrections()
    return store[day] ?? {}
  } catch {
    return {}
  }
}

export async function writeDriverCorrection(
  day: string,
  stopId: string,
  itemKey: string,
  correction: DriverCorrection | null,
) {
  if (!isDay(day) || !isToken(stopId) || !isToken(itemKey)) return false
  if (correction && !validCorrection(correction)) return false
  let store: Store = {}
  try {
    store = await loadCorrections()
  } catch {
    store = {}
  }
  const dayRows = { ...(store[day] ?? {}) }
  const stopRows = { ...(dayRows[stopId] ?? {}) }
  if (!correction) delete stopRows[itemKey]
  else {
    stopRows[itemKey] = {
      quantity: correction.quantity,
      name: correction.name,
      at: correction.at ?? new Date().toISOString(),
    }
  }
  if (Object.keys(stopRows).length === 0) delete dayRows[stopId]
  else dayRows[stopId] = stopRows
  if (Object.keys(dayRows).length === 0) delete store[day]
  else store[day] = dayRows

  const body = `${JSON.stringify(store)}\n`
  let localOk = false
  const localFile = localDataPath(correctionsName())
  try {
    await mkdir(path.dirname(localFile), { recursive: true })
    await writeFile(localFile, body)
    localOk = true
  } catch {
    localOk = false
  }
  const remoteOk = await writeDataText(correctionsName(), body)
  return remoteOk || localOk
}

function isDay(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value)
}

function isToken(value: string) {
  return value.length > 0 && value.length <= 300 && !/[\u0000-\u001f]/.test(value)
}

function validCorrection(value: DriverCorrection) {
  return (
    Number.isInteger(value.quantity) &&
    value.quantity >= 0 &&
    value.quantity <= 999 &&
    value.name.length <= 80 &&
    !/[\u0000-\u001f]/.test(value.name)
  )
}

function parseCorrection(value: unknown): DriverCorrection | null {
  if (!value || typeof value !== "object") return null
  const row = value as { quantity?: unknown; name?: unknown; at?: unknown }
  const quantity = typeof row.quantity === "number" ? row.quantity : Number(row.quantity)
  const name = typeof row.name === "string" ? row.name.trim() : ""
  const at = typeof row.at === "string" && /^\d{4}-\d{2}-\d{2}T/.test(row.at) ? row.at : ""
  const correction = { quantity, name, ...(at ? { at } : {}) }
  return validCorrection(correction) ? correction : null
}

function parseStore(value: unknown): Store {
  if (!value || typeof value !== "object") return {}
  const store: Store = {}
  for (const [day, stops] of Object.entries(value)) {
    if (!isDay(day) || !stops || typeof stops !== "object") continue
    const dayRows: DayCorrections = {}
    for (const [stopId, items] of Object.entries(stops)) {
      if (!isToken(stopId) || !items || typeof items !== "object") continue
      const stopRows: StopCorrections = {}
      for (const [itemKey, row] of Object.entries(items)) {
        if (!isToken(itemKey)) continue
        const correction = parseCorrection(row)
        if (correction) stopRows[itemKey] = correction
      }
      if (Object.keys(stopRows).length > 0) dayRows[stopId] = stopRows
    }
    if (Object.keys(dayRows).length > 0) store[day] = dayRows
  }
  return store
}
