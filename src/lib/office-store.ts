import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"

import { readDataText, writeDataText } from "@/lib/stored-json"

const FILE = path.join(process.cwd(), "data", "office-auth.json")
const OBJECT = "office-auth.json"

export type OfficeAuthRecord = {
  totpSecret: string
  totpConfirmed: boolean
}

export function officeIsProtected(record: OfficeAuthRecord | null) {
  return record?.totpConfirmed === true
}

export async function readOfficeAuth(): Promise<OfficeAuthRecord | null> {
  const local = await readLocal()
  const remote = await readRemote()
  // A confirmed record is the one already in Google Authenticator.
  // An unconfirmed file on a fresh server must not replace it.
  if (local?.totpConfirmed) return local
  return remote ?? local
}

export async function writeOfficeAuth(record: OfficeAuthRecord) {
  const body = `${JSON.stringify(record, null, 2)}\n`
  try {
    await mkdir(path.dirname(FILE), { recursive: true })
    await writeFile(FILE, body)
  } catch {
    // The cloud disk does not keep this file. The shared copy does.
  }
  const saved = await writeDataText(OBJECT, body)
  if (!saved) throw new Error("office auth was not saved")
}

function parseOfficeAuth(parsed: unknown): OfficeAuthRecord | null {
  if (!parsed || typeof parsed !== "object") return null
  const record = parsed as Partial<OfficeAuthRecord>
  if (typeof record.totpSecret !== "string" || !record.totpSecret) return null
  return {
    totpSecret: record.totpSecret,
    totpConfirmed: record.totpConfirmed === true,
  }
}

async function readLocal() {
  try {
    return parseOfficeAuth(JSON.parse(await readFile(FILE, "utf8")))
  } catch {
    return null
  }
}

async function readRemote() {
  try {
    return parseOfficeAuth(JSON.parse(await readDataText(OBJECT)))
  } catch {
    return null
  }
}
