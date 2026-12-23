export type CustomerVisit = {
  id: string
  name: string
  address: string
  day: string
  cancelled?: boolean
}

export type CustomerOrderMark = 1 | 2 | 3

export function customerOrderMark(count: number): CustomerOrderMark | null {
  if (count === 1 || count === 2 || count === 3) return count
  return null
}

export function isNewCustomer(count: number) {
  return count === 1
}

export function sameCustomer(
  left: { name: string; address: string },
  right: { name: string; address: string },
) {
  const leftAddress = addressKey(left.address)
  const rightAddress = addressKey(right.address)
  if (leftAddress && rightAddress) return leftAddress === rightAddress
  const leftName = nameKey(left.name)
  const rightName = nameKey(right.name)
  return Boolean(leftName && rightName && leftName === rightName)
}

export function customerVisitCount(
  visits: readonly CustomerVisit[],
  current: { id: string; name: string; address: string; day: string },
  day: string,
) {
  const seen = new Set<string>()
  let count = 0
  for (const visit of visits) {
    if (visit.cancelled) continue
    if (!visit.day || visit.day > day) continue
    if (!sameCustomer(visit, current)) continue
    if (seen.has(visit.id)) continue
    seen.add(visit.id)
    count += 1
  }
  if (!seen.has(current.id) && current.day <= day) count += 1
  return count
}

function nameKey(name: string) {
  return fold(name).replace(/[^a-z0-9]+/g, " ").trim()
}

function addressKey(address: string) {
  const street = fold(address)
    .split(",")[0]
    ?.replace(/\b(germany|deutschland)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
  if (!street || street === "adresse non indiquee" || street === "адрес не указан") return ""
  return street
}

function fold(value: string) {
  return value
    .toLocaleLowerCase("de-DE")
    .replaceAll("ä", "ae")
    .replaceAll("ö", "oe")
    .replaceAll("ü", "ue")
    .replaceAll("ß", "ss")
    .replaceAll("straße", "strasse")
}
