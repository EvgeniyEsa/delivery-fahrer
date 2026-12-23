import { readStoredText, writeDataText } from "@/lib/stored-json"

import {
  DELIVERY_REASON_CHOICES,
  isDeliveryReason,
  parseDeliveryReasons,
} from "@/lib/delivery-reasons-parse"

const FILE = "delivery-reasons.json"

export { DELIVERY_REASON_CHOICES, isDeliveryReason, parseDeliveryReasons }

export async function listDeliveryReasons() {
  const text = await readStoredText(FILE)
  if (!text) return new Map<string, string>()
  try {
    return new Map(Object.entries(parseDeliveryReasons(JSON.parse(text))))
  } catch {
    return new Map<string, string>()
  }
}

export async function recordDeliveryReason(id: string, reason: string) {
  const stopId = id.trim()
  const note = reason.trim()
  if (!stopId || !note) return { ok: false as const }
  const current = await listDeliveryReasons()
  if (current.get(stopId) === note) return { ok: true as const }
  const next = Object.fromEntries(current)
  next[stopId] = note
  const saved = await writeDataText(FILE, `${JSON.stringify(next, null, 2)}\n`)
  return saved ? ({ ok: true as const } as const) : ({ ok: false as const } as const)
}
