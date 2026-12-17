export type ShopifyBuyer = {
  email: string
  name: string
  phone: string
  address: string
  latitude: number | null
  longitude: number | null
}

export type ExistingClient = {
  name: string
  email: string
  phone: string
}

export function isImportedShopifyClient(client: {
  comment: string
  products: unknown[]
  deliveryDates: unknown[]
}) {
  return (
    client.comment.trim() === "Shopify" &&
    client.products.length === 0 &&
    client.deliveryDates.length === 0
  )
}

export function foldClientName(value: string) {
  return value
    .toLocaleLowerCase("de-DE")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ß/g, "ss")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ")
}

export function phoneKey(value: string) {
  const digits = value.replace(/\D/g, "")
  return digits.length >= 8 ? digits.slice(-10) : ""
}

export function uniqueShopifyBuyers(orders: ShopifyBuyer[]) {
  const seen = new Set<string>()
  const buyers: ShopifyBuyer[] = []
  for (const order of orders) {
    const email = order.email.trim().toLowerCase()
    if (!email || seen.has(email)) continue
    seen.add(email)
    buyers.push({ ...order, email })
  }
  return buyers
}

export function planShopifyImport(existing: ExistingClient[], buyers: ShopifyBuyer[]) {
  const emails = new Set(
    existing.map((client) => client.email.trim().toLowerCase()).filter(Boolean),
  )
  const phones = new Map<string, ExistingClient[]>()
  const names = new Map<string, ExistingClient[]>()
  for (const client of existing) {
    const phone = phoneKey(client.phone)
    if (phone) phones.set(phone, [...(phones.get(phone) ?? []), client])
    const name = foldClientName(client.name)
    if (name) names.set(name, [...(names.get(name) ?? []), client])
  }

  const adding: ShopifyBuyer[] = []
  let already = 0
  for (const buyer of buyers) {
    const email = buyer.email.trim().toLowerCase()
    if (email && emails.has(email)) {
      already += 1
      continue
    }
    const phone = phoneKey(buyer.phone)
    const samePhone = phone ? phones.get(phone) ?? [] : []
    if (
      samePhone.length > 0 &&
      samePhone.every((client) => !client.email.trim() || client.email.trim().toLowerCase() === email)
    ) {
      already += 1
      continue
    }
    const name = foldClientName(buyer.name)
    const words = name ? name.split(" ") : []
    const sameName = name ? names.get(name) ?? [] : []
    const namedWithoutEmail = sameName.filter((client) => !client.email.trim())
    const strongName = words.length >= 2 || (words.length === 1 && words[0].length >= 8)
    if (strongName && namedWithoutEmail.length === 1 && sameName.length === 1) {
      already += 1
      continue
    }
    adding.push(buyer)
  }
  return { already, adding }
}
