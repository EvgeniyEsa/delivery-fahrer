export type EveningLine = {
  name: string
  quantity: number
  article: string
}

export function parseEveningLines(value: unknown): EveningLine[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return []
    const line = item as Partial<EveningLine>
    const name = typeof line.name === "string" ? line.name.trim() : ""
    const article = typeof line.article === "string" ? line.article.trim() : ""
    const quantity = typeof line.quantity === "number" ? line.quantity : Number(line.quantity)
    if (!name || !Number.isInteger(quantity) || quantity < 1 || quantity > 999) return []
    return [{ name, article, quantity }]
  })
}
