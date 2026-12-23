import { mkdir, writeFile } from "node:fs/promises"
import path from "node:path"

import { readDataText, writeDataText } from "@/lib/stored-json"
import { localDataDir, localDataPath } from "./local-data-dir.ts"

const FILE = localDataPath("driver-days.json")
const NAME = "driver-days.json"
const DAY = /^\d{4}-\d{2}-\d{2}$/

export type DriverDays = {
  chosen: boolean
  dates: string[]
  committedOn: string | null
}

export async function readDriverDays(): Promise<DriverDays> {
  try {
    return parseDriverDays(JSON.parse(await readDataText(NAME)))
  } catch {
    return { chosen: false, dates: [], committedOn: null }
  }
}

export function driverWorksOn(day: string, days: DriverDays) {
  if (!days.chosen) return true
  return days.dates.includes(day)
}

export async function writeDriverDays(dates: string[], committedOn: string) {
  const body = `${JSON.stringify({ chosen: true, dates, committedOn }, null, 2)}\n`
  let localOk = false
  try {
    await mkdir(path.dirname(FILE), { recursive: true })
    await writeFile(FILE, body)
    localOk = true
  } catch {
    localOk = false
  }
  const remoteOk = await writeDataText(NAME, body)
  return remoteOk || localOk
}

function parseDriverDays(value: unknown): DriverDays {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { chosen: false, dates: [], committedOn: null }
  }
  const record = value as { chosen?: unknown; dates?: unknown; committedOn?: unknown }
  if (record.chosen !== true) return { chosen: false, dates: [], committedOn: null }
  const dates = Array.isArray(record.dates)
    ? [...new Set(record.dates.filter((day): day is string => typeof day === "string" && DAY.test(day)))].sort()
    : []
  const committedOn = typeof record.committedOn === "string" && DAY.test(record.committedOn) ? record.committedOn : null
  return { chosen: true, dates, committedOn }
}
