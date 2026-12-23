import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"

import { parseCalendar, seedLoonaGift, type CalendarBook } from "@/lib/office-calendar"
import { readStoredText, writeDataText } from "@/lib/stored-json"
import { localDataDir, localDataPath } from "./local-data-dir.ts"

const NAME = "office-calendar.json"
const FILE = localDataPath(NAME)

export async function loadOfficeCalendar(): Promise<CalendarBook> {
  const remote = await readStoredText(NAME)
  let text = remote
  if (!text?.trim()) {
    try {
      text = await readFile(FILE, "utf8")
    } catch {
      text = null
    }
  }
  let book = seedLoonaGift(parseCalendar(text ? safeJson(text) : null))
  if (!remote?.includes("gift-loona-2027-06-02")) await saveOfficeCalendar(book)
  return book
}

export async function saveOfficeCalendar(book: CalendarBook) {
  const body = `${JSON.stringify(book, null, 2)}\n`
  const remoteOk = await writeDataText(NAME, body)
  let localOk = false
  try {
    await mkdir(path.dirname(FILE), { recursive: true })
    await writeFile(FILE, body)
    localOk = true
  } catch {
    localOk = false
  }
  return remoteOk || localOk
}

function safeJson(text: string) {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}
