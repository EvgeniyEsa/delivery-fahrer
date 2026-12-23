import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"

import { parsePurchaseLinks, seedKnownPurchaseLinks, type PurchaseLinkBook } from "@/lib/purchase-links"
import { readStoredText, writeDataText } from "@/lib/stored-json"
import { localDataDir, localDataPath } from "./local-data-dir.ts"

const NAME = "purchase-links.json"
const FILE = localDataPath(NAME)

export async function loadPurchaseLinks(): Promise<PurchaseLinkBook> {
  const remote = await readStoredText(NAME)
  let text = remote
  if (!text?.trim()) {
    try {
      text = await readFile(FILE, "utf8")
    } catch {
      text = null
    }
  }
  const book = seedKnownPurchaseLinks(parsePurchaseLinks(text ? safeJson(text) : null))
  if (!remote?.includes("shop-karton-eu")) await savePurchaseLinks(book)
  return book
}

export async function savePurchaseLinks(book: PurchaseLinkBook) {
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
