export type BakeryMailSourceLine = {
  name: string
  article: string
  quantity: number
  addition?: boolean
}

export function bakeryMailLinesForLetter(
  bakery: string,
  items: BakeryMailSourceLine[],
) {
  return items.flatMap((item) => {
    if (item.quantity <= 0 || item.name === "Trinkgeld") return []
    if (bakery === "Kockartz" && item.addition) return []
    return [{ name: item.name, article: item.article, quantity: item.quantity }]
  })
}
