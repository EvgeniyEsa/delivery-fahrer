import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"

import { readStoredBytes, writeStoredBytes } from "@/lib/stored-json"

const DIR = path.join(process.cwd(), "data", "printen-documents")
const MAX_BYTES = 8 * 1024 * 1024

export function printenDocumentId(id: string) {
  return /^[A-Za-z0-9-]{1,80}$/.test(id) ? id : null
}

export async function savePrintenDocument(id: string, bytes: Uint8Array) {
  if (!printenDocumentId(id) || bytes.byteLength < 5 || bytes.byteLength > MAX_BYTES) return false
  if (new TextDecoder().decode(bytes.subarray(0, 5)) !== "%PDF-") return false
  let local = false
  try {
    await mkdir(DIR, { recursive: true })
    await writeFile(path.join(DIR, `${id}.pdf`), bytes)
    local = true
  } catch {
    local = false
  }
  const remote = await writeStoredBytes(`printen-documents/${id}.pdf`, bytes, "application/pdf")
  if (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_SERVICE_ROLE_KEY) return remote
  return local || remote
}

export async function loadPrintenDocument(id: string) {
  if (!printenDocumentId(id)) return null
  try {
    return new Uint8Array(await readFile(path.join(DIR, `${id}.pdf`)))
  } catch {
    return readStoredBytes(`printen-documents/${id}.pdf`)
  }
}
