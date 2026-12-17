import type { ClientBakery } from "@/lib/order-changes"
import { readStoredText, writeDataText } from "@/lib/stored-json"

const OBJECT = "cabinet-bakery.json"

const BAKERIES = new Set<ClientBakery>(["Heidbüchel", "Moss", "Kockartz"])

const MOSS_FIRST = new Set([
  "e0008fde-5739-412f-80b3-e67c52d33fea",
  "1bb342a4-e6d8-4fce-a4c5-18fc65a8f92c",
  "f5d63b69-00b0-464c-9a90-ca124ee10f94",
])

type Store = Record<string, ClientBakery>

export function isClientBakery(value: string): value is ClientBakery {
  return BAKERIES.has(value as ClientBakery)
}

export async function readCabinetBakeries(): Promise<Store> {
  const text = await readStoredText(OBJECT)
  if (!text) return {}
  try {
    const parsed = JSON.parse(text) as unknown
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {}
    const store: Store = {}
    for (const [id, value] of Object.entries(parsed)) {
      if (typeof value === "string" && isClientBakery(value)) store[id] = value
    }
    return store
  } catch {
    return {}
  }
}

export function bakeryFromStore(store: Store, subscriberIds: string[]): "" | ClientBakery {
  for (const id of subscriberIds) {
    const bakery = store[id]
    if (bakery) return bakery
  }
  if (subscriberIds.some((id) => MOSS_FIRST.has(id))) return "Moss" as const
  return ""
}

export async function cabinetBakeryFor(subscriberIds: string[]) {
  return bakeryFromStore(await readCabinetBakeries(), subscriberIds)
}

export async function writeCabinetBakery(subscriberIds: string[], bakery: ClientBakery) {
  const store = await readCabinetBakeries()
  for (const id of subscriberIds) {
    if (id) store[id] = bakery
  }
  return writeDataText(OBJECT, `${JSON.stringify(store, null, 2)}\n`)
}
