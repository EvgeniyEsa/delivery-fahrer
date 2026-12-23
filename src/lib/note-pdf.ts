export type NoteDocument = {
  title: string
  date: string
  customer: string
  address: string
  rows: Array<{ name: string; quantity: string; image?: NoteLogo | null }>
  totalLabel: string
  total: string
  notes: string[]
}

export type NoteLogo = {
  jpeg: Uint8Array
  width: number
  height: number
}

const PAGE_WIDTH = 595
const PAGE_HEIGHT = 842
const MARGIN = 48
const RIGHT = PAGE_WIDTH - MARGIN

export function buildNotePdf(note: NoteDocument, logo: NoteLogo | null) {
  const pages: string[] = []
  let commands: string[] = []
  let y = PAGE_HEIGHT - MARGIN

  function newPage() {
    if (commands.length > 0) pages.push(commands.join("\n"))
    commands = []
    y = PAGE_HEIGHT - MARGIN
  }

  function ensure(height: number) {
    if (y - height >= MARGIN) return
    newPage()
    drawText(note.title, MARGIN, y, 12, true)
    y -= 22
  }

  function drawText(text: string, x: number, baseline: number, size: number, bold = false, gray = false) {
    commands.push(
      "BT",
      gray ? "0.35 0.35 0.35 rg" : "0 0 0 rg",
      `/${bold ? "F2" : "F1"} ${size} Tf`,
      `1 0 0 1 ${round(x)} ${round(baseline)} Tm`,
      `${pdfString(text)} Tj`,
      "ET",
    )
  }

  function drawRight(text: string, baseline: number, size: number, bold = false) {
    const x = Math.max(MARGIN, RIGHT - textWidth(text, size))
    drawText(text, x, baseline, size, bold)
  }

  if (logo) {
    const height = 22
    const width = (logo.width / logo.height) * height
    commands.push(
      "q",
      `${round(width)} 0 0 ${round(height)} ${MARGIN} ${round(y - height)} cm`,
      "/Im1 Do",
      "Q",
    )
  } else {
    drawText("Brötli", MARGIN, y - 14, 14, true)
  }
  drawRight(note.title, y - 14, 16, true)
  y -= 28
  if (note.date) {
    drawRight(note.date, y, 9)
    y -= 18
  }
  y -= 8
  if (note.customer) {
    drawText(note.customer, MARGIN, y, 11, true)
    y -= 15
  }
  if (note.address) {
    for (const line of wrap(note.address, 10, RIGHT - MARGIN)) {
      drawText(line, MARGIN, y, 10)
      y -= 13
    }
  }
  y -= 10
  drawText("Produkt", MARGIN, y, 9, false, true)
  drawRight("Menge", y, 9)
  y -= 6
  commands.push(`0.75 0.75 0.75 RG`, `${MARGIN} ${round(y)} m ${RIGHT} ${round(y)} l S`)
  y -= 16

  const pictures: NoteLogo[] = []
  for (const row of note.rows) {
    const photo = row.image
    const thumb = photo ? 28 : 0
    const indent = photo ? thumb + 8 : 0
    const lines = wrap(row.name, 10, RIGHT - MARGIN - 70 - indent)
    const block = Math.max(lines.length * 14, thumb)
    ensure(block + 8)
    const top = y
    if (photo) {
      pictures.push(photo)
      const imageName = `Im${(logo ? 1 : 0) + pictures.length}`
      commands.push(
        "q",
        `${thumb} 0 0 ${thumb} ${MARGIN} ${round(top + 8 - thumb)} cm`,
        `/${imageName} Do`,
        "Q",
      )
    }
    lines.forEach((line, index) => {
      drawText(line, MARGIN + indent, y, 10)
      if (index === 0) drawRight(row.quantity, y, 10)
      y -= 14
    })
    if (thumb > lines.length * 14) y -= thumb - lines.length * 14
    commands.push(`0.9 0.9 0.9 RG`, `${MARGIN} ${round(y + 4)} m ${RIGHT} ${round(y + 4)} l S`)
  }

  y -= 8
  ensure(20)
  drawText(note.totalLabel || "Stück", MARGIN, y, 11, true)
  drawRight(note.total, y, 11, true)
  y -= 22

  for (const noteLine of note.notes) {
    for (const line of wrap(noteLine, 9, RIGHT - MARGIN)) {
      ensure(14)
      drawText(line, MARGIN, y, 9, false, true)
      y -= 13
    }
    y -= 4
  }

  if (commands.length > 0) pages.push(commands.join("\n"))
  return assemble(pages.length > 0 ? pages : ["BT ET"], logo, undefined, pictures)
}

export type InvoicePdfLine = {
  name: string
  quantity: string
  unit: string
  amount: string
  note?: string
}

export type InvoicePdf = {
  number: string
  issuedOn: string
  dueOn: string
  periodLabel: string
  customerName: string
  customerLines: string[]
  lines: InvoicePdfLine[]
  totalLabel: string
  total: string
}

const INVOICE_SELLER = ["Brötli", "Wolferskaul 4", "52078 Aachen"]
const INVOICE_COMPANY = [
  "Evgenii Esaulko",
  "Wolferskaul 4, 52078 Aachen",
  "USt-IdNr. DE329269618",
  "info@broetli.com",
  "+49 241 95 87 4000 WhatsApp",
]

export function buildInvoicePdf(invoice: InvoicePdf, logo: NoteLogo | null) {
  const pages: string[] = []
  let commands: string[] = []
  let y = PAGE_HEIGHT - MARGIN
  const footerHeight = 132
  const footerTop = MARGIN + footerHeight

  function flush() {
    if (commands.length > 0) pages.push(commands.join("\n"))
    commands = []
  }

  function text(value: string, x: number, baseline: number, size: number, bold = false, gray = false) {
    commands.push(
      "BT",
      gray ? "0.40 0.40 0.40 rg" : "0 0 0 rg",
      `/${bold ? "F2" : "F1"} ${size} Tf`,
      `1 0 0 1 ${round(x)} ${round(baseline)} Tm`,
      `${pdfString(value)} Tj`,
      "ET",
    )
  }

  function rightText(value: string, edge: number, baseline: number, size: number, bold = false, gray = false) {
    text(value, edge - textWidth(value, size), baseline, size, bold, gray)
  }

  function rule(x: number, baseline: number, width: number, shade = "0.82 0.82 0.82") {
    commands.push(`${shade} RG`, "0.6 w", `${round(x)} ${round(baseline)} m ${round(x + width)} ${round(baseline)} l S`)
  }

  function fill(x: number, bottom: number, width: number, height: number, shade: string) {
    commands.push(`${shade} rg`, `${round(x)} ${round(bottom)} ${round(width)} ${round(height)} re f`)
  }

  function tableHeader() {
    const height = 18
    fill(MARGIN, y - height + 4, RIGHT - MARGIN, height, "0.96 0.96 0.96")
    const baseline = y - 9
    text("PRODUKTE & DIENSTLEISTUNGEN", MARGIN + 6, baseline, 8, false, true)
    rightText("MENGE", 392, baseline, 8, false, true)
    rightText("EINZELPREIS", 478, baseline, 8, false, true)
    rightText("BETRAG", RIGHT - 6, baseline, 8, false, true)
    y -= height + 8
  }

  function letterhead(continued: boolean) {
    y = PAGE_HEIGHT - MARGIN
    if (logo) {
      const height = 34
      const width = (logo.width / logo.height) * height
      commands.push(
        "q",
        `${round(width)} 0 0 ${round(height)} ${MARGIN} ${round(y - height)} cm`,
        "/Im1 Do",
        "Q",
      )
    } else {
      text("Brötli", MARGIN, y - 18, 16, true)
    }
    rightText(continued ? `Rechnung ${invoice.number}` : "Rechnung", RIGHT, y - 22, continued ? 14 : 26, true)
    y -= 52
    if (continued) {
      tableHeader()
      return
    }
    INVOICE_SELLER.forEach((line, index) => {
      text(line, MARGIN, y, 10, index === 0)
      y -= 13
    })
    y -= 16

    const meta = [
      ["Rechnungsnummer", invoice.number],
      ["Rechnungsdatum", invoice.issuedOn],
      ["Fälligkeitsdatum", invoice.dueOn],
      ["Liefertermine", invoice.periodLabel],
    ]
    const valueX = RIGHT - 150
    const labelX = valueX - 128
    let left = y
    text("Rechnung an", MARGIN, left, 10, true)
    left -= 14
    for (const line of [invoice.customerName, ...invoice.customerLines].filter(Boolean)) {
      for (const wrapped of wrap(line, 10, Math.max(120, labelX - MARGIN - 16))) {
        text(wrapped, MARGIN, left, 10, false)
        left -= 13
      }
    }
    let right = y
    for (const [label, value] of meta) {
      text(label, labelX, right, 10, true)
      text(value, valueX, right, 10)
      right -= 14
    }
    y = Math.min(left, right) - 16
    const productTop = PAGE_HEIGHT - (118 * 72) / 25.4
    if (y > productTop) y = productTop
    tableHeader()
  }

  function ensureRow(height: number) {
    if (y - height >= footerTop + 36) return
    flush()
    letterhead(true)
  }

  letterhead(false)
  for (const line of invoice.lines) {
    const nameLines = wrap(line.name, 10, 300)
    const note = line.note?.trim() ?? ""
    const height = nameLines.length * 13 + (note ? 11 : 0) + 8
    ensureRow(height)
    nameLines.forEach((nameLine, index) => {
      text(nameLine, MARGIN + 6, y, 10)
      if (index === 0) {
        rightText(line.quantity, 392, y, 10)
        rightText(line.unit, 478, y, 10)
        rightText(line.amount, RIGHT - 6, y, 10)
      }
      y -= 13
    })
    if (note) {
      rightText(note, RIGHT - 6, y, 8, false, true)
      y -= 11
    }
    y -= 4
    rule(MARGIN, y + 2, RIGHT - MARGIN, "0.90 0.90 0.90")
    y -= 10
  }

  const totalHeight = 24
  if (y - totalHeight < footerTop + 12) {
    flush()
    letterhead(true)
  }
  y -= 8
  const boxWidth = 230
  const boxX = RIGHT - boxWidth
  const boxBottom = y - totalHeight + 6
  commands.push(
    "0.75 0.75 0.75 RG",
    "0.7 w",
    `${round(boxX)} ${round(boxBottom)} ${round(boxWidth)} ${round(totalHeight)} re S`,
  )
  text(invoice.totalLabel, boxX + 8, boxBottom + 8, 10, true)
  rightText(invoice.total, RIGHT - 8, boxBottom + 8, 10, true)

  const foot = footerTop
  rule(MARGIN, foot, RIGHT - MARGIN, "0.88 0.88 0.88")
  let row = foot - 16
  text("Brötli", MARGIN, row, 9, true)
  row -= 12
  for (const line of INVOICE_COMPANY) {
    text(line, MARGIN, row, 8, false, true)
    row -= 11
  }
  let bank = foot - 16
  rightText("Bankverbindung", RIGHT, bank, 9, true)
  bank -= 12
  for (const line of ["Evgenii Esaulko, Commerzbank", "IBAN DE10 3904 0013 0118 4407 00", "BIC COBADEFXXX"]) {
    rightText(line, RIGHT, bank, 8, false, true)
    bank -= 11
  }
  const closing = Math.min(row, bank) - 8
  text("Sie können uns jederzeit über den WhatsApp-Chat kontaktieren.", MARGIN, closing, 9)
  text("Vielen Dank für Ihre Treue und Ihre Bestellungen bei uns.", MARGIN, closing - 16, 9)
  text("Ihr Brötli-Team", MARGIN, closing - 28, 9)

  flush()
  return assemble(pages.length > 0 ? pages : ["BT ET"], logo)
}

export type SummarySheet = {
  customer: string
  period: string
  columns: string[]
  lines: Array<{ date: string; quantities: string[]; zeroed?: boolean[] }>
  footers: Array<{ label: string; values: string[] }>
  total: string
  note: string
}

const SHEET_WIDTH = 595
const SHEET_HEIGHT = 842
const SHEET_MARGIN = 36

export function buildSummaryPdf(sheet: SummarySheet) {
  const pages: string[] = []
  let commands: string[] = []
  const inner = SHEET_WIDTH - SHEET_MARGIN * 2
  const size = 10

  function flush() {
    if (commands.length > 0) pages.push(commands.join("\n"))
    commands = []
  }

  function text(value: string, x: number, baseline: number, fontSize: number, bold = false, gray = false, red = false) {
    commands.push(
      "BT",
      red ? "0.73 0.11 0.11 rg" : gray ? "0.35 0.35 0.35 rg" : "0 0 0 rg",
      `/${bold ? "F2" : "F1"} ${fontSize} Tf`,
      `1 0 0 1 ${round(x)} ${round(baseline)} Tm`,
      `${pdfString(value)} Tj`,
      "ET",
    )
  }

  function fill(x: number, y: number, width: number, height: number, shade: string) {
    commands.push(`${shade} rg`, `${round(x)} ${round(y)} ${round(width)} ${round(height)} re f`)
  }

  function paintHeader(top: number) {
    text("Zusammenfassung", SHEET_MARGIN, top - 14, 16, true)
    text(sheet.period, SHEET_WIDTH - SHEET_MARGIN - textWidth(sheet.period, 10), top - 14, 10, false, true)
    text(sheet.customer, SHEET_MARGIN, top - 32, 11, true)
    return top - 48
  }

  const labels = [""]
    .concat(sheet.lines.map((line) => line.date))
    .concat(sheet.footers.map((footer) => footer.label))
  let dateWidth = Math.max(48, ...labels.map((label) => textWidth(label, size))) + 14
  let columnWidths = sheet.columns.map((name, index) => {
    const values = [name]
      .concat(sheet.lines.map((line) => line.quantities[index] ?? ""))
      .concat(sheet.footers.map((footer) => footer.values[index] ?? ""))
    return Math.max(28, ...values.map((value) => textWidth(value, size))) + 16
  })
  let tableWidth = dateWidth + columnWidths.reduce((sum, width) => sum + width, 0)
  if (tableWidth > 0) {
    const scale = inner / tableWidth
    dateWidth *= scale
    columnWidths = columnWidths.map((width) => width * scale)
    tableWidth = inner
  }

  let y = paintHeader(SHEET_HEIGHT - SHEET_MARGIN)
  const rowHeight = size + 8

  function paintRow(label: string, values: string[], shade: boolean, bold = false, reds: boolean[] = []) {
    if (y - rowHeight < SHEET_MARGIN) {
      flush()
      y = paintHeader(SHEET_HEIGHT - SHEET_MARGIN)
    }
    if (shade) fill(SHEET_MARGIN, y - rowHeight, tableWidth, rowHeight, "0.89 0.89 0.89")
    text(label, SHEET_MARGIN + 2, y - rowHeight + 4, size, bold)
    values.forEach((value, index) => {
      if (!value) return
      const width = columnWidths[index] ?? 0
      const left = SHEET_MARGIN + dateWidth + columnWidths.slice(0, index).reduce((sum, item) => sum + item, 0)
      text(value, left + width - 6 - textWidth(value, size), y - rowHeight + 4, size, bold, false, reds[index] === true)
    })
    y -= rowHeight
  }

  paintRow("", sheet.columns, false, true)
  sheet.lines.forEach((line, index) => paintRow(line.date, line.quantities, index % 2 === 1, false, line.zeroed ?? []))
  sheet.footers.forEach((footer, index) => paintRow(footer.label, footer.values, false, index === 0))
  y -= 8
  text(sheet.total, SHEET_MARGIN + tableWidth - textWidth(sheet.total, 12), y - 14, 12, true)
  if (sheet.note) {
    y -= 30
    for (const line of wrap(sheet.note, 9, inner)) {
      if (y < SHEET_MARGIN) {
        flush()
        y = paintHeader(SHEET_HEIGHT - SHEET_MARGIN)
      }
      text(line, SHEET_MARGIN, y, 9, false, true)
      y -= 12
    }
  }
  flush()
  return assemble(pages.length > 0 ? pages : ["BT ET"], null, { width: SHEET_WIDTH, height: SHEET_HEIGHT })
}

function assemble(
  pages: string[],
  logo: NoteLogo | null,
  size = { width: PAGE_WIDTH, height: PAGE_HEIGHT },
  images: NoteLogo[] = [],
) {
  const objects: Uint8Array[] = []
  const pageCount = pages.length
  const pageIds = pages.map((_, index) => 3 + index)
  const contentIds = pages.map((_, index) => 3 + pageCount + index)
  const fontRegular = 3 + pageCount * 2
  const fontBold = fontRegular + 1
  const pictures = [...(logo ? [logo] : []), ...images]
  const firstImageId = fontBold + 1

  objects.push(ascii(`<< /Type /Catalog /Pages 2 0 R >>`))
  objects.push(
    ascii(
      `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pages.length} >>`,
    ),
  )

  pages.forEach((_, index) => {
    const resources = [`/Font << /F1 ${fontRegular} 0 R /F2 ${fontBold} 0 R >>`]
    if (pictures.length > 0) {
      const dict = pictures.map((_, imageIndex) => `/Im${imageIndex + 1} ${firstImageId + imageIndex} 0 R`).join(" ")
      resources.push(`/XObject << ${dict} >>`)
    }
    objects.push(
      ascii(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${size.width} ${size.height}] /Resources << ${resources.join(" ")} >> /Contents ${contentIds[index]} 0 R >>`,
      ),
    )
  })

  for (const page of pages) {
    const stream = ascii(page)
    objects.push(concat([ascii(`<< /Length ${stream.length} >>\nstream\n`), stream, ascii(`\nendstream`)]))
  }

  objects.push(ascii(`<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>`))
  objects.push(
    ascii(`<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>`),
  )
  for (const picture of pictures) {
    objects.push(
      concat([
        ascii(
          `<< /Type /XObject /Subtype /Image /Width ${picture.width} /Height ${picture.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${picture.jpeg.length} >>\nstream\n`,
        ),
        picture.jpeg,
        ascii(`\nendstream`),
      ]),
    )
  }

  const chunks: Uint8Array[] = [ascii("%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n")]
  const offsets: number[] = [0]
  let position = chunks[0].length
  objects.forEach((object, index) => {
    offsets.push(position)
    const wrapped = concat([ascii(`${index + 1} 0 obj\n`), object, ascii(`\nendobj\n`)])
    chunks.push(wrapped)
    position += wrapped.length
  })
  const xrefAt = position
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  for (const offset of offsets.slice(1)) xref += `${String(offset).padStart(10, "0")} 00000 n \n`
  xref += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF`
  chunks.push(ascii(xref))
  return concat(chunks)
}

function wrap(text: string, size: number, maxWidth: number) {
  const lines = text.split("\n").flatMap((part) => wrapLine(part, size, maxWidth))
  return lines.length > 0 ? lines : [""]
}

function wrapLine(text: string, size: number, maxWidth: number) {
  const words = text.split(/\s+/).filter(Boolean)
  const lines: string[] = []
  let current = ""
  for (const word of words) {
    const next = current ? `${current} ${word}` : word
    if (current && textWidth(next, size) > maxWidth) {
      lines.push(current)
      current = word
    } else {
      current = next
    }
  }
  if (current) lines.push(current)
  return lines
}

function textWidth(text: string, size: number) {
  let width = 0
  for (const char of text) {
    width += (char === " " ? 280 : /[0-9]/.test(char) ? 556 : /[A-ZÄÖÜ]/.test(char) ? 720 : /[ilj.,:]/.test(char) ? 280 : 520)
  }
  return (width / 1000) * size
}

const WIN_ANSI: Record<string, number> = {
  "€": 0x80,
  "‚": 0x82,
  "„": 0x84,
  "…": 0x85,
  "†": 0x86,
  "‡": 0x87,
  "‰": 0x89,
  "Š": 0x8a,
  "‹": 0x8b,
  "Œ": 0x8c,
  "Ž": 0x8e,
  "‘": 0x91,
  "’": 0x92,
  "“": 0x93,
  "”": 0x94,
  "•": 0x95,
  "–": 0x96,
  "—": 0x97,
  "˜": 0x98,
  "™": 0x99,
  "š": 0x9a,
  "›": 0x9b,
  "œ": 0x9c,
  "ž": 0x9e,
  "Ÿ": 0x9f,
  "¡": 0xa1,
  "¢": 0xa2,
  "£": 0xa3,
  "¤": 0xa4,
  "¥": 0xa5,
  "¦": 0xa6,
  "§": 0xa7,
  "¨": 0xa8,
  "©": 0xa9,
  "ª": 0xaa,
  "«": 0xab,
  "¬": 0xac,
  "®": 0xae,
  "¯": 0xaf,
  "°": 0xb0,
  "±": 0xb1,
  "²": 0xb2,
  "³": 0xb3,
  "´": 0xb4,
  "µ": 0xb5,
  "¶": 0xb6,
  "·": 0xb7,
  "¸": 0xb8,
  "¹": 0xb9,
  "º": 0xba,
  "»": 0xbb,
  "¼": 0xbc,
  "½": 0xbd,
  "¾": 0xbe,
  "¿": 0xbf,
  À: 0xc0,
  Á: 0xc1,
  Â: 0xc2,
  Ã: 0xc3,
  Ä: 0xc4,
  Å: 0xc5,
  Æ: 0xc6,
  Ç: 0xc7,
  È: 0xc8,
  É: 0xc9,
  Ê: 0xca,
  Ë: 0xcb,
  Ì: 0xcc,
  Í: 0xcd,
  Î: 0xce,
  Ï: 0xcf,
  Ñ: 0xd1,
  Ò: 0xd2,
  Ó: 0xd3,
  Ô: 0xd4,
  Õ: 0xd5,
  Ö: 0xd6,
  Ø: 0xd8,
  Ù: 0xd9,
  Ú: 0xda,
  Û: 0xdb,
  Ü: 0xdc,
  Ý: 0xdd,
  Þ: 0xde,
  ß: 0xdf,
  à: 0xe0,
  á: 0xe1,
  â: 0xe2,
  ã: 0xe3,
  ä: 0xe4,
  å: 0xe5,
  æ: 0xe6,
  ç: 0xe7,
  è: 0xe8,
  é: 0xe9,
  ê: 0xea,
  ë: 0xeb,
  ì: 0xec,
  í: 0xed,
  î: 0xee,
  ï: 0xef,
  ñ: 0xf1,
  ò: 0xf2,
  ó: 0xf3,
  ô: 0xf4,
  õ: 0xf5,
  ö: 0xf6,
  ø: 0xf8,
  ù: 0xf9,
  ú: 0xfa,
  û: 0xfb,
  ü: 0xfc,
  ý: 0xfd,
  þ: 0xfe,
  ÿ: 0xff,
}

function pdfString(text: string) {
  let out = ""
  const normalized = text
    .replaceAll("\u00a0", " ")
    .replaceAll("\u202f", " ")
    .replaceAll("\u2007", " ")
    .replaceAll("\u2009", " ")
    .replaceAll("×", "x")
    .replaceAll("→", "->")
  for (const char of normalized) {
    const code = char.charCodeAt(0)
    const byte = code < 128 ? code : (WIN_ANSI[char] ?? 0x3f)
    if (byte === 0x28 || byte === 0x29 || byte === 0x5c) out += `\\${String.fromCharCode(byte)}`
    else if (byte < 32 || byte > 126) out += `\\${byte.toString(8).padStart(3, "0")}`
    else out += String.fromCharCode(byte)
  }
  return `(${out})`
}

function round(value: number) {
  return Math.round(value * 100) / 100
}

function ascii(value: string) {
  return new TextEncoder().encode(value)
}

function concat(parts: Uint8Array[]) {
  const size = parts.reduce((sum, part) => sum + part.length, 0)
  const out = new Uint8Array(size)
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}
