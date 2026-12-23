import { inflateRawSync } from "node:zlib"

import { roundMoney } from "@/lib/invoice-math"
import { extractTextItems, getDocumentProxy } from "unpdf"

const MAX_LINES = 200
const MAX_PDF_PAGES = 4

export type AmazonFileLine = {
  name: string
  quantity: number
  amount: number
}

export type AmazonFileDraft = {
  customerName: string
  customerLines: string[]
  lines: AmazonFileLine[]
  issuedOn: string
  orderNumber: string
}

type Glyph = { x: number; y: number; str: string }

export async function readAmazonInvoiceFile(
  name: string,
  bytes: Uint8Array,
): Promise<{ ok: true; draft: AmazonFileDraft } | { ok: false; error: string }> {
  const lower = name.toLowerCase()
  try {
    if (lower.endsWith(".pdf") || isPdf(bytes)) {
      const draft = await parseAmazonOrderPdf(bytes)
      if (!draft) {
        return {
          ok: false,
          error: "Не вижу в PDF заказ Amazon. Нужны покупатель, номер заказа и товары.",
        }
      }
      return { ok: true, draft }
    }
    const grid = lower.endsWith(".xlsx") ? xlsxGrid(bytes) : textGrid(decodeText(bytes))
    const draft = parseEconomics(grid)
    if (!draft) {
      return {
        ok: false,
        error:
          "Не вижу в файле товары Amazon. Нужен отчёт с колонками Produktname, Nettoumsatzerlös и Nettoanzahl verkaufter Einheiten.",
      }
    }
    return { ok: true, draft }
  } catch {
    return { ok: false, error: "Не удалось прочитать файл. Нужен Excel или CSV отчёта Amazon." }
  }
}

export function parseEconomics(rows: string[][]): AmazonFileDraft | null {
  const headerAt = rows.findIndex((row) => row.some((cell) => fold(cell) === "produktname"))
  if (headerAt < 0) return null
  const headers = rows[headerAt].map((cell) => fold(cell))
  const nameCol = headers.findIndex((header) => header === "produktname")
  const amountCol = headers.findIndex((header) => header.includes("nettoumsatzerloes"))
  if (nameCol < 0 || amountCol < 0) return null
  let quantityCol = -1
  for (let index = amountCol + 1; index < Math.min(headers.length, amountCol + 12); index += 1) {
    if (headers[index]?.includes("nettoanzahl verkaufter einheiten")) {
      quantityCol = index
      break
    }
  }
  if (quantityCol < 0) return null
  const marketCol = headers.findIndex((header) => header.includes("marketplace"))
  const lines: AmazonFileLine[] = []
  let market = ""
  for (const row of rows.slice(headerAt + 1)) {
    const name = (row[nameCol] ?? "").replace(/\s+/g, " ").trim()
    if (!name || /gesamt|enthalt gebuhren|enthaelt gebuehren/.test(fold(name))) continue
    const quantity = wholeNumber(row[quantityCol] ?? "")
    const amount = money(row[amountCol] ?? "")
    if (quantity == null || amount == null || amount <= 0) continue
    if (!market && marketCol >= 0) market = (row[marketCol] ?? "").trim()
    lines.push({ name: name.slice(0, 240), quantity, amount })
    if (lines.length > MAX_LINES) return null
  }
  if (lines.length === 0) return null
  return {
    customerName: "Amazon",
    customerLines: market ? [`amazon.${market.toLowerCase()}`] : ["amazon.de"],
    lines,
    issuedOn: "",
    orderNumber: "",
  }
}

const MONTHS: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  mai: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  okt: 10,
  nov: 11,
  dez: 12,
}

async function parseAmazonOrderPdf(bytes: Uint8Array): Promise<AmazonFileDraft | null> {
  if (!isPdf(bytes)) return null
  const pdf = await getDocumentProxy(bytes.slice())
  if (pdf.numPages < 1 || pdf.numPages > MAX_PDF_PAGES) return null
  const extracted = await extractTextItems(pdf)
  const glyphs = extracted.items.flatMap((page) =>
    page
      .filter((item) => item.str.trim())
      .map((item) => ({ x: item.x, y: item.y, str: item.str.replace(/\s+/g, " ").trim() })),
  )
  return orderFromGlyphs(glyphs)
}

function orderFromGlyphs(glyphs: Glyph[]): AmazonFileDraft | null {
  const deliver = glyphs.find((glyph) => glyph.str === "Liefern an:" || glyph.str === "Liefern an")
  const orderGlyph = glyphs.find((glyph) => glyph.str.startsWith("Bestellnummer"))
  const orderNumber = orderGlyph ? /^Bestellnummer:\s*(\d{3}-\d{7}-\d{7})\s*$/.exec(orderGlyph.str)?.[1] ?? "" : ""
  if (!deliver || !orderGlyph || !orderNumber) return null
  const address = lineTexts(
    glyphs.filter(
      (glyph) => glyph.y < deliver.y - 2 && glyph.y > orderGlyph.y + 2 && glyph.x < deliver.x + 130,
    ),
  )
  const customerName = address[0]?.slice(0, 160) ?? ""
  if (customerName.length < 2) return null
  const headerName = glyphs.find((glyph) => glyph.str === "Produktdetails")
  const headerPrice = glyphs.find((glyph) => glyph.str.startsWith("Preis pro Einheit"))
  const headerTotal = glyphs.find((glyph) => glyph.str.startsWith("Gesamtbestellsumme"))
  if (!headerName || !headerPrice || !headerTotal) return null
  const quantities = glyphs
    .filter(
      (glyph) =>
        glyph.y < headerName.y - 4 &&
        glyph.x < headerName.x - 4 &&
        glyph.x > headerName.x - 80 &&
        /^\d{1,5}$/.test(glyph.str),
    )
    .sort((left, right) => right.y - left.y)
  const lines: AmazonFileLine[] = []
  for (const [index, quantityGlyph] of quantities.entries()) {
    const quantity = Number(quantityGlyph.str)
    const floor = quantities[index + 1]?.y ?? -Infinity
    const name = lineTexts(
      glyphs.filter(
        (glyph) =>
          glyph.x >= headerName.x - 2 &&
          glyph.x < headerPrice.x - 8 &&
          glyph.y <= quantityGlyph.y + 3 &&
          glyph.y > floor + 3,
      ),
    )
    const parts: string[] = []
    for (const row of name) {
      if (/^(SKU|ASIN|Zustand|Bestellposten)/i.test(row)) break
      parts.push(row)
    }
    const product = parts.join(" ").replace(/\s+/g, " ").trim()
    if (!product || quantity < 1 || quantity > 99999) continue
    const unit = money(sameRow(glyphs, quantityGlyph.y, headerPrice.x - 15, headerTotal.x - 12))
    const extended = money(sameRow(glyphs, quantityGlyph.y, headerTotal.x - 12, headerTotal.x + 160))
    const amount = extended ?? (unit == null ? null : roundMoney(unit * quantity))
    if (amount == null || amount <= 0) continue
    lines.push({ name: product.slice(0, 240), quantity, amount })
    if (lines.length > MAX_LINES) return null
  }
  const shipping = labeledAmount(glyphs, /gesamtbetrag versand/i)
  if (shipping != null && shipping > 0) lines.push({ name: "Versand", quantity: 1, amount: shipping })
  if (lines.length === 0) return null
  const stated = labeledAmount(glyphs, /^gesamtbetrag:?$/i)
  const sum = roundMoney(lines.reduce((total, line) => total + line.amount, 0))
  if (stated != null && Math.abs(stated - sum) > 0.02) return null
  const issuedOn = orderDate(glyphs)
  return {
    customerName,
    customerLines: [...address.slice(1, 5), `Bestellung ${orderNumber}`].filter(Boolean).map((line) => line.slice(0, 160)),
    lines,
    issuedOn,
    orderNumber,
  }
}

function orderDate(glyphs: Glyph[]) {
  const label = glyphs.find((glyph) => glyph.str.startsWith("Bestellt am"))
  const value = label
    ? glyphs.find((glyph) => glyph.x > label.x + 8 && Math.abs(glyph.y - label.y) <= 2)
    : undefined
  return germanDate(value?.str ?? "")
}

function germanDate(value: string) {
  const match = /(\d{1,2})\.\s*([A-Za-zÄÖÜäöü]{3,})\.?\s+(\d{4})/.exec(value)
  if (!match) return ""
  const month = MONTHS[match[2].toLocaleLowerCase("de-DE").replace("ä", "a").slice(0, 3)]
  const day = Number(match[1])
  const year = Number(match[3])
  if (!month || day < 1 || day > 31 || year < 2020 || year > 2100) return ""
  const iso = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`
  const date = new Date(Date.UTC(year, month - 1, day))
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return ""
  return iso
}

function labeledAmount(glyphs: Glyph[], label: RegExp) {
  const glyph = glyphs.find((item) => label.test(item.str))
  if (!glyph) return null
  const amount = glyphs
    .filter((item) => item.x > glyph.x + 8 && Math.abs(item.y - glyph.y) <= 2 && /\d/.test(item.str))
    .sort((left, right) => left.x - right.x)[0]
  return amount ? money(amount.str) : null
}

function sameRow(glyphs: Glyph[], y: number, fromX: number, toX: number) {
  return glyphs
    .filter((glyph) => glyph.x >= fromX && glyph.x < toX && Math.abs(glyph.y - y) <= 3)
    .sort((left, right) => left.x - right.x)
    .map((glyph) => glyph.str)
    .join(" ")
}

function lineTexts(glyphs: Glyph[]) {
  const sorted = [...glyphs].sort((left, right) => right.y - left.y || left.x - right.x)
  const rows: Glyph[][] = []
  for (const glyph of sorted) {
    const row = rows.find((entry) => Math.abs(entry[0].y - glyph.y) <= 2)
    if (row) row.push(glyph)
    else rows.push([glyph])
  }
  return rows
    .map((row) =>
      row
        .sort((left, right) => left.x - right.x)
        .map((glyph) => glyph.str)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim(),
    )
    .filter(Boolean)
}

function isPdf(bytes: Uint8Array) {
  return bytes.length >= 5 && new TextDecoder().decode(bytes.subarray(0, 5)) === "%PDF-"
}

function textGrid(text: string) {
  const source = text.replace(/^\uFEFF/, "")
  const delimiter = delimiterOf(source)
  const rows: string[][] = []
  let row: string[] = []
  let cell = ""
  let quoted = false
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index]
    if (quoted) {
      if (char === '"') {
        if (source[index + 1] === '"') {
          cell += '"'
          index += 1
        } else quoted = false
      } else cell += char
      continue
    }
    if (char === '"') {
      quoted = true
      continue
    }
    if (char === delimiter) {
      row.push(clean(cell))
      cell = ""
      continue
    }
    if (char === "\n" || char === "\r") {
      if (char === "\r" && source[index + 1] === "\n") index += 1
      row.push(clean(cell))
      if (row.some(Boolean)) rows.push(row)
      row = []
      cell = ""
      continue
    }
    cell += char
  }
  row.push(clean(cell))
  if (row.some(Boolean)) rows.push(row)
  return rows
}

function delimiterOf(text: string) {
  const sample = text.slice(0, 4000)
  const tabs = sample.split("\t").length
  const semicolons = sample.split(";").length
  const commas = sample.split(",").length
  if (tabs >= semicolons && tabs >= commas) return "\t"
  return semicolons > commas ? ";" : ","
}

function decodeText(bytes: Uint8Array) {
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes)
  return new TextDecoder("utf-8", { fatal: false }).decode(bytes)
}

function xlsxGrid(bytes: Uint8Array) {
  const files = unzip(bytes)
  const shared = sharedStrings(files.get("xl/sharedStrings.xml") ?? new Uint8Array())
  const sheetName =
    [...files.keys()].find((name) => /^xl\/worksheets\/sheet\d+\.xml$/.test(name)) ?? "xl/worksheets/sheet1.xml"
  const sheet = files.get(sheetName)
  if (!sheet) throw new Error("xlsx")
  const xml = new TextDecoder().decode(sheet)
  const rows: string[][] = []
  for (const match of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const cells: string[] = []
    for (const cellMatch of match[1].matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g)) {
      const ref = /r="([A-Z]+)\d+"/.exec(cellMatch[1])
      const column = ref ? columnIndex(ref[1]) : cells.length
      const kind = /t="([^"]+)"/.exec(cellMatch[1])?.[1] ?? ""
      const value = /<v>([\s\S]*?)<\/v>/.exec(cellMatch[2])?.[1] ?? ""
      const inline = [...cellMatch[2].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((item) => decodeXml(item[1])).join("")
      const text = kind === "s" ? shared[Number(value)] ?? "" : kind === "inlineStr" ? inline : decodeXml(value)
      while (cells.length < column) cells.push("")
      cells[column] = text
    }
    if (cells.some((value) => value.trim())) rows.push(cells)
  }
  if (rows.length === 0) throw new Error("xlsx")
  return rows
}

function sharedStrings(bytes: Uint8Array) {
  const xml = new TextDecoder().decode(bytes)
  return [...xml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map((match) =>
    [...match[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((item) => decodeXml(item[1])).join(""),
  )
}

function unzip(bytes: Uint8Array) {
  const files = new Map<string, Uint8Array>()
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let offset = 0
  while (offset + 30 <= bytes.length && view.getUint32(offset, true) === 0x04034b50) {
    const flags = view.getUint16(offset + 6, true)
    const method = view.getUint16(offset + 8, true)
    let compressedSize = view.getUint32(offset + 18, true)
    const nameLength = view.getUint16(offset + 26, true)
    const extraLength = view.getUint16(offset + 28, true)
    const nameStart = offset + 30
    const name = new TextDecoder().decode(bytes.subarray(nameStart, nameStart + nameLength))
    const dataStart = nameStart + nameLength + extraLength
    if ((flags & 0x8) !== 0 && compressedSize === 0) {
      const marker = findDescriptor(bytes, dataStart)
      if (marker < 0) throw new Error("xlsx")
      compressedSize = marker - dataStart
    }
    const compressed = bytes.subarray(dataStart, dataStart + compressedSize)
    const data = method === 0 ? compressed : method === 8 ? inflateRawSync(compressed) : null
    if (!data) throw new Error("xlsx")
    files.set(name, data)
    offset = dataStart + compressedSize + ((flags & 0x8) !== 0 && view.getUint32(offset + 18, true) === 0 ? 16 : 0)
  }
  if (files.size === 0) throw new Error("xlsx")
  return files
}

function findDescriptor(bytes: Uint8Array, from: number) {
  for (let index = from; index + 4 < bytes.length; index += 1) {
    if (bytes[index] === 0x50 && bytes[index + 1] === 0x4b && bytes[index + 2] === 0x07 && bytes[index + 3] === 0x08) {
      return index
    }
  }
  return -1
}

function columnIndex(letters: string) {
  let index = 0
  for (const letter of letters) index = index * 26 + (letter.charCodeAt(0) - 64)
  return index - 1
}

function decodeXml(value: string) {
  return value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
}

function money(value: string) {
  const cleaned = clean(value).replace(/€|eur/gi, "").replace(/\s/g, "").trim()
  if (!cleaned || cleaned === "-") return null
  const negative = cleaned.startsWith("-") || cleaned.startsWith("(")
  const numeric = cleaned.replace(/[()]/g, "").replace(/^-/, "")
  const normalized = numeric.includes(",") ? numeric.replace(/\./g, "").replace(",", ".") : numeric
  const amount = Number(normalized)
  if (!Number.isFinite(amount)) return null
  return roundMoney(negative ? -Math.abs(amount) : amount)
}

function wholeNumber(value: string) {
  const cleaned = clean(value).replace(/\s/g, "").replace(",", ".")
  if (!cleaned) return null
  const quantity = Number(cleaned)
  if (!Number.isFinite(quantity) || quantity < 1 || quantity > 99999) return null
  return Math.round(quantity)
}

function clean(value: string) {
  return value.replace(/[\u00a0\u202f]/g, " ").trim()
}

function fold(value: string) {
  return clean(value)
    .toLocaleLowerCase("de-DE")
    .replaceAll("ß", "ss")
    .replaceAll("ä", "ae")
    .replaceAll("ö", "oe")
    .replaceAll("ü", "ue")
    .replace(/\s+/g, " ")
}
