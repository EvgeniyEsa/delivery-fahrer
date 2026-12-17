export const CHEAP_ROLL_MAX = 1
export const FREE_ROLLS = 2
export const BASKET_MAX = 30

export const BASKET_BAKERIES = ["Heidbüchel", "Moss", "Kockartz"] as const

export type BasketBakery = (typeof BASKET_BAKERIES)[number]

export type BasketPick = {
  productId: string
  quantity: number
}

export type BasketProduct = {
  id: string
  name: string
  sku: string
  price: number
  type: string
  bakery: BasketBakery
  image: string
}

export type QuotedLine = {
  productId: string
  name: string
  sku: string
  bakery: BasketBakery
  quantity: number
  price: number
  free: number
  charge: number
}

const BAKERY = new Set<string>(BASKET_BAKERIES)

export function isBasketBakery(vendor: string): vendor is BasketBakery {
  return BAKERY.has(vendor)
}

export function isCheapRoll(product: { type: string; price: number }) {
  return product.type === "Brötchen" && product.price > 0 && product.price <= CHEAP_ROLL_MAX
}

export function quoteBasket(picks: readonly BasketPick[], shelf: readonly BasketProduct[]) {
  const byId = new Map(shelf.map((product) => [product.id, product]))
  const chosen: { product: BasketProduct; quantity: number }[] = []
  for (const pick of picks) {
    const product = byId.get(pick.productId)
    if (!product || !Number.isInteger(pick.quantity) || pick.quantity <= 0) continue
    chosen.push({ product, quantity: Math.min(pick.quantity, BASKET_MAX) })
  }

  let freeLeft = FREE_ROLLS
  const freeById = new Map<string, number>()
  const cheap = chosen
    .filter((row) => isCheapRoll(row.product))
    .sort(
      (left, right) =>
        right.product.price - left.product.price ||
        left.product.name.localeCompare(right.product.name, "de"),
    )
  for (const row of cheap) {
    const free = Math.min(row.quantity, freeLeft)
    freeLeft -= free
    freeById.set(row.product.id, free)
  }

  const lines: QuotedLine[] = chosen.map((row) => {
    const free = freeById.get(row.product.id) ?? 0
    const paid = row.quantity - free
    const charge = Math.round(paid * row.product.price * 50) / 100
    return {
      productId: row.product.id,
      name: row.product.name,
      sku: row.product.sku,
      bakery: row.product.bakery,
      quantity: row.quantity,
      price: row.product.price,
      free,
      charge,
    }
  })
  const charge = Math.round(lines.reduce((sum, line) => sum + line.charge, 0) * 100) / 100
  const freePieces = lines.reduce((sum, line) => sum + line.free, 0)
  return { lines, charge, freePieces }
}
