export type EveningLine = {
  name: string
  quantity: number
  article: string
}

export function deliveryDayLines<T>(saved: T[] | undefined, standing: T[]): T[] {
  return saved ?? standing
}

export function keptEveningVersion(version: { at?: unknown; lines?: unknown }): {
  at: string | null
  lines: EveningLine[]
} | null {
  const lines = parseEveningLines(version.lines)
  const dated = typeof version.at === "string" && !Number.isNaN(Date.parse(version.at)) ? version.at : ""
  if (lines.length === 0) return dated ? { at: dated, lines: [] } : null
  return { at: dated || null, lines }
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
