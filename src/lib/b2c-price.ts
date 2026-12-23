// B2C pays the catalog price as-is. For Heidbüchel that price is the invoice
// Bruttopreis, the same shelf price as the offline bakery shop. The baker's 35%
// discount is Brötli's purchase discount, not a customer markup or discount.
export function catalogCustomerPrice(price: number | null) {
  return typeof price === "number" && Number.isFinite(price) ? price : null
}
