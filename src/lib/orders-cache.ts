export const ORDERS_CACHE_MS = 60_000
export const SHOPIFY_SYNC_MS = 60_000

export function ordersCacheFresh(savedAt: number | null, now: number, ttl = ORDERS_CACHE_MS) {
  if (savedAt == null || !Number.isFinite(savedAt)) return false
  return now - savedAt < ttl
}

export function shopifySyncDue(lastSync: number | null, now: number, ttl = SHOPIFY_SYNC_MS) {
  if (lastSync == null || !Number.isFinite(lastSync)) return true
  return now - lastSync >= ttl
}
