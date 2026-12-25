import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"

import { documentFile } from "@/lib/printen-expense-file"
import { readStoredBytes, writeStoredBytes } from "@/lib/stored-json"
import { localDataDir, localDataPath } from "./local-data-dir.ts"

const DIR = localDataPath("printen-documents")
const MAX_BYTES = 8 * 1024 * 1024

export function printenDocumentId(id: string) {
  return /^[A-Za-z0-9-]{1,80}$/.test(id) ? id : null
}

const EXTENSIONS = ["pdf", "jpg", "png", "csv"] as const

export async function savePrintenDocument(id: string, bytes: Uint8Array) {
  const file = documentFile(bytes)
  if (!printenDocumentId(id) || !file || bytes.byteLength < 5 || bytes.byteLength > MAX_BYTES) return false
  let local = false
  try {
    await mkdir(DIR, { recursive: true })
    await writeFile(path.join(DIR, `${id}.${file.ext}`), bytes)
    local = true
  } catch {
    local = false
  }
  const remote = await writeStoredBytes(`printen-documents/${id}.${file.ext}`, bytes, file.type)
  if (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_SERVICE_ROLE_KEY) return remote
  return local || remote
}

export async function loadPrintenDocument(id: string) {
  if (!printenDocumentId(id)) return null
  for (const ext of EXTENSIONS) {
    try {
      return new Uint8Array(await readFile(path.join(DIR, `${id}.${ext}`)))
    } catch {
      // The next extension is the other copy of this document.
    }
  }
  for (const ext of EXTENSIONS) {
    const remote = await readStoredBytes(`printen-documents/${id}.${ext}`)
    if (remote) return remote
  }
  return null
}
