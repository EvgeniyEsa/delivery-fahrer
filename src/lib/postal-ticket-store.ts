import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"

import { previewPath } from "@/lib/data-scope"
import { postalTicketBytesOk, postalTicketName, postalTicketSrc } from "@/lib/postal-ticket"
import { readStoredBytes, readStoredText, writeDataText, writeStoredBytes } from "@/lib/stored-json"
import { localDataDir, localDataPath } from "./local-data-dir.ts"

type TicketIndex = Record<string, { day: string; at: string }>

function objectName(name: string) {
  return previewPath(`postal-tickets/${name}`)
}

function indexObjectName() {
  return previewPath("postal-tickets.json")
}

function localIndexPath() {
  return localDataPath(indexObjectName())
}

function localPhotoPath(name: string) {
  return localDataPath(objectName(name))
}

async function readIndex(): Promise<TicketIndex> {
  try {
    const parsed = JSON.parse(await readFile(localIndexPath(), "utf8")) as TicketIndex
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed
  } catch {
    // The phone reads the bucket when this device has no local copy.
  }
  const remote = await readStoredText(indexObjectName())
  if (!remote) return {}
  try {
    const parsed = JSON.parse(remote) as TicketIndex
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

export async function listPostalTickets(day: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return {}
  const index = await readIndex()
  const srcs: Record<string, string> = {}
  for (const [orderId, row] of Object.entries(index)) {
    if (row?.day !== day) continue
    const src = postalTicketSrc(day, orderId)
    if (src) srcs[orderId] = src
  }
  return srcs
}

export async function readPostalTicket(day: string, orderId: string) {
  const name = postalTicketName(day, orderId)
  if (!name) return null
  try {
    return new Uint8Array(await readFile(localPhotoPath(name)))
  } catch {
    return readStoredBytes(objectName(name))
  }
}

export async function storePostalTicket(day: string, orderId: string, bytes: Uint8Array) {
  const name = postalTicketName(day, orderId)
  if (!name || !postalTicketBytesOk(bytes.byteLength)) return null
  const file = localPhotoPath(name)
  await mkdir(path.dirname(file), { recursive: true })
  await writeFile(file, bytes)
  await writeStoredBytes(objectName(name), bytes, "image/jpeg")
  const index = await readIndex()
  index[orderId] = { day, at: new Date().toISOString() }
  const body = JSON.stringify(index)
  const indexFile = localIndexPath()
  await mkdir(path.dirname(indexFile), { recursive: true })
  await writeFile(indexFile, body)
  await writeDataText(indexObjectName(), body)
  return postalTicketSrc(day, orderId)
}
