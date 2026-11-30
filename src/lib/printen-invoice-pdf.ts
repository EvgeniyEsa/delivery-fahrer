import { extractTextItems, getDocumentProxy } from "unpdf"

type TextItem = Awaited<ReturnType<typeof extractTextItems>>["items"][number][number]

const MAX_PAGES = 8

export async function invoiceRowsFromPdf(bytes: Uint8Array) {
  if (bytes.length < 5 || new TextDecoder().decode(bytes.subarray(0, 5)) !== "%PDF-") {
    throw new Error("not-pdf")
  }
  const pdf = await getDocumentProxy(bytes)
  if (pdf.numPages > MAX_PAGES) throw new Error("too-many-pages")
  const extracted = await extractTextItems(pdf)
  return extracted.items.flatMap((page) => rowsFromItems(page))
}

function rowsFromItems(items: TextItem[]) {
  const glyphs = items.filter((item) => item.str.trim())
  const sorted = [...glyphs].sort((left, right) => right.y - left.y || left.x - right.x)
  const rows: TextItem[][] = []
  for (const glyph of sorted) {
    const row = rows.find((entry) => Math.abs(entry[0].y - glyph.y) <= Math.max(2, entry[0].fontSize * 0.35))
    if (row) row.push(glyph)
    else rows.push([glyph])
  }
  return rows
    .map((row) => {
      row.sort((left, right) => left.x - right.x)
      let text = ""
      let end = -Infinity
      for (const glyph of row) {
        if (text && glyph.x > end + Math.max(1.5, glyph.fontSize * 0.15)) text += " "
        text += glyph.str
        end = glyph.x + glyph.width
      }
      return text.replace(/\s+/g, " ").trim()
    })
    .filter(Boolean)
}
