export function rateButtonLabel(saved: string, current: string) {
  const stored = normalizeRate(saved)
  if (!stored) return "Сохранить ставку"
  return stored === normalizeRate(current) ? "Сохранено" : "Сохранить ставку"
}

function normalizeRate(value: string) {
  return value.trim().replace(/\s/g, "").replace(",", ".")
}
