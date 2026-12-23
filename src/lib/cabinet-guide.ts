import { readStoredText, writeDataText } from "./stored-json.ts"

const OBJECT = "cabinet-guide.json"

type Store = Record<string, string>

export function guideFromStore(store: Store, subscriberIds: string[], fallback: string) {
  for (const id of subscriberIds) {
    const guide = store[id]?.trim()
    if (guide) return guide
  }
  return fallback
}

export function withCabinetGuide(store: Store, subscriberIds: string[], guide: string) {
  const next = { ...store }
  const text = guide.trim()
  for (const id of subscriberIds) {
    if (!id) continue
    if (text) next[id] = text
    else delete next[id]
  }
  return next
}

export async function readCabinetGuides(): Promise<Store> {
  const text = await readStoredText(OBJECT)
  if (!text) return {}
  try {
    const parsed = JSON.parse(text) as unknown
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {}
    const store: Store = {}
    for (const [id, value] of Object.entries(parsed)) {
      if (typeof value === "string" && value.trim()) store[id] = value
    }
    return store
  } catch {
    return {}
  }
}

export async function writeCabinetGuide(subscriberIds: string[], guide: string) {
  const store = withCabinetGuide(await readCabinetGuides(), subscriberIds, guide)
  return writeDataText(OBJECT, `${JSON.stringify(store, null, 2)}\n`)
}
