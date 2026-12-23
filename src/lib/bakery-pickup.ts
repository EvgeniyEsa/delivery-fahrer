export const EGG_PICKUP = "Eier"

export function eggPickupKey(
  item: { article: string; name: string; addition?: boolean },
  index: number,
) {
  return `${EGG_PICKUP}|${item.article}|${item.name}|${item.addition ? "add" : "main"}|${index}`
}

export function eggKeysTaken(itemKeys: readonly string[], taken: readonly string[]) {
  const keys = itemKeys.filter((key) => key.startsWith(`${EGG_PICKUP}|`))
  return keys.every((key) => taken.includes(key))
}

export function requiredPickupKeys(
  items: ReadonlyArray<{ name: string; bakery: string; article: string; addition?: boolean }>,
  fallbackBakery: string,
) {
  return items.flatMap((item, index) => {
    if (item.name === "Trinkgeld") return []
    if (/\beier\b/i.test(item.name)) return [eggPickupKey(item, index)]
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

export function stopBakeriesPacked(bakeries: readonly string[], packed: readonly string[]) {
  return bakeries.length > 0 && bakeries.every((bakery) => packed.includes(bakery))
}

export function stopFullyCollected(
  bakeries: readonly string[],
  packed: readonly string[],
  itemKeys: readonly string[],
  taken: readonly string[],
) {
  const marked = stopBakeriesPacked(bakeries, packed)
  const gathered = itemKeys.length === 0 || itemKeys.every((key) => taken.includes(key))
  return marked && gathered
}

/** A packed bakery leaves the collect phase even when item keys no longer match. */
export function stopReadyForGo(
  bakeries: readonly string[],
  packed: readonly string[],
  itemKeys: readonly string[],
  taken: readonly string[],
) {
  if (bakeries.length === 0 && itemKeys.length === 0) return true
  return stopBakeriesPacked(bakeries, packed) || stopFullyCollected(bakeries, packed, itemKeys, taken)
}
