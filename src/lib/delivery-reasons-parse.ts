export const CANNOT_APPROACH_REASON = "невозможно подъехать ближе"

export const DELIVERY_REASON_CHOICES = [
  CANNOT_APPROACH_REASON,
  "клиент отсутствует",
  "нет доступа к адресу",
  "другое",
] as const

export function isDeliveryReason(value: string) {
  const note = value.trim()
  return (DELIVERY_REASON_CHOICES as readonly string[]).includes(note)
}

export function parseDeliveryReasons(parsed: unknown) {
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {}
  return Object.fromEntries(
    Object.entries(parsed).filter(
      (entry): entry is [string, string] =>
        typeof entry[0] === "string" && entry[0].length > 0 && typeof entry[1] === "string" && entry[1].length > 0,
    ),
  )
}
