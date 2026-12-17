import { splitProductArticle } from "@/lib/product-article"

export function nameWithoutArticle(name: string, article: string) {
  let text = name.trim()
  const code = article.trim()
  if (code) {
    const escaped = code.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    text = text.replace(new RegExp(`^${escaped}\\s*[·•\\-–—|:]*\\s*`, "i"), "").trim()
  }
  const parsed = splitProductArticle(text)
  return (parsed.article ? parsed.name : text).trim()
}

export function bakeryGoodsText(
  bakery: string,
  lines: { name: string; quantity: number; article: string }[],
) {
  const rows = lines.flatMap((line) => {
    const name = nameWithoutArticle(line.name, line.article)
    if (!name || line.quantity <= 0) return []
    return [`${name} × ${line.quantity}`]
  })
  return [`Bäckerei ${bakery}`, "", ...rows].join("\n")
}
