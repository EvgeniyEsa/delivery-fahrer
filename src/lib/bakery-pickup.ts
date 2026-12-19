export function requiredPickupKeys(
  items: ReadonlyArray<{ name: string; bakery: string; article: string; addition?: boolean }>,
  fallbackBakery: string,
) {
  return items.flatMap((item, index) => {
    if (item.name === "Trinkgeld") return []
    const bakery = item.bakery || fallbackBakery
    if (!bakery) return []
    return [`${bakery}|${item.article}|${item.name}|${item.addition ? "add" : "main"}|${index}`]
  })
}

export function keysForBakery(itemKeys: readonly string[], bakery: string) {
  const prefix = `${bakery}|`
  return itemKeys.filter((key) => key.startsWith(prefix))
}

export function bakeryKeysTaken(itemKeys: readonly string[], bakery: string, taken: readonly string[]) {
  const keys = keysForBakery(itemKeys, bakery)
  return keys.length === 0 || keys.every((key) => taken.includes(key))
}

export function activePickupBakery<T extends string>(
  bakeries: readonly T[],
  packing: T | null,
  packed: readonly T[],
) {
  if (packing && bakeries.includes(packing) && !packed.includes(packing)) return packing
  return bakeries.find((bakery) => !packed.includes(bakery)) ?? bakeries[0] ?? null
}

export function bakeryPickupReady(
  stopIds: readonly string[],
  packed: Record<string, readonly string[]> | null,
  bakery: string,
) {
  return stopIds.every((id) => (packed?.[id] ?? []).includes(bakery))
}

export function stopFullyCollected(
  bakeries: readonly string[],
  packed: readonly string[],
  itemKeys: readonly string[],
  taken: readonly string[],
) {
  const marked = bakeries.length > 0 && bakeries.every((bakery) => packed.includes(bakery))
  const gathered = itemKeys.length === 0 || itemKeys.every((key) => taken.includes(key))
  return marked && gathered
}
