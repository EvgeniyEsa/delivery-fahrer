import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"

import {
  emptyOfficeLoginGuard,
  parseOfficeLoginGuard,
  type OfficeLoginGuard,
} from "@/lib/office-login-guard"
import { readStoredText, writeDataText } from "@/lib/stored-json"
import { localDataDir, localDataPath } from "./local-data-dir.ts"

const NAME = "office-login-guard.json"
const FILE = localDataPath(NAME)

export async function loadOfficeLoginGuard(): Promise<OfficeLoginGuard> {
  const remote = await readStoredText(NAME)
  if (remote?.trim()) return parseOfficeLoginGuard(remote)
  try {
    return parseOfficeLoginGuard(await readFile(FILE, "utf8"))
  } catch {
    return emptyOfficeLoginGuard()
  }
}

export async function saveOfficeLoginGuard(book: OfficeLoginGuard) {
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
