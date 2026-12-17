export function correctionToStore(
  originalName: string,
  originalQuantity: number,
  quantity: number,
  name: string,
): { quantity: number; name: string } | null {
  const nextName = name.trim()
  const storedName = nextName === originalName ? "" : nextName
  if (quantity === originalQuantity && storedName === "") return null
  return { quantity, name: storedName }
}

export type PendingCorrection = {
  quantity: number
  name: string
  clear: boolean
}

type PendingDay = Record<string, Record<string, PendingCorrection>>

function storageKey(day: string) {
  return `driver-corrections:${day}`
}

export function readPendingCorrections(day: string): PendingDay {
  try {
    const raw = localStorage.getItem(storageKey(day))
    const parsed = raw ? JSON.parse(raw) : null
    if (!parsed || typeof parsed !== "object") return {}
    const pending: PendingDay = {}
    for (const [stopId, items] of Object.entries(parsed)) {
      if (!items || typeof items !== "object") continue
      const rows: Record<string, PendingCorrection> = {}
      for (const [itemKey, row] of Object.entries(items)) {
        if (!row || typeof row !== "object") continue
        const quantity = "quantity" in row && typeof row.quantity === "number" ? row.quantity : Number.NaN
        const name = "name" in row && typeof row.name === "string" ? row.name : ""
        const clear = "clear" in row && row.clear === true
        if (!clear && (!Number.isInteger(quantity) || quantity < 0 || quantity > 999)) continue
        rows[itemKey] = { quantity: clear ? 0 : quantity, name, clear }
      }
      if (Object.keys(rows).length > 0) pending[stopId] = rows
    }
    return pending
  } catch {
    return {}
  }
}

export function writePendingCorrection(day: string, stopId: string, itemKey: string, row: PendingCorrection) {
  const pending = readPendingCorrections(day)
  const stop = { ...(pending[stopId] ?? {}), [itemKey]: row }
  pending[stopId] = stop
  localStorage.setItem(storageKey(day), JSON.stringify(pending))
}

export function forgetPendingCorrection(day: string, stopId: string, itemKey: string) {
  const pending = readPendingCorrections(day)
  const stop = { ...(pending[stopId] ?? {}) }
  delete stop[itemKey]
  if (Object.keys(stop).length === 0) delete pending[stopId]
  else pending[stopId] = stop
  if (Object.keys(pending).length === 0) localStorage.removeItem(storageKey(day))
  else localStorage.setItem(storageKey(day), JSON.stringify(pending))
}

export function pendingCorrectionCount(day: string) {
  return Object.values(readPendingCorrections(day)).reduce((sum, stop) => sum + Object.keys(stop).length, 0)
}
