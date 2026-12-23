export const AUSZUG_DATE_WINDOW_DAYS = 15
export const AUSZUG_FLASH_MS = 2500
export const AUSZUG_PRIVATE_LABEL = "приват"
export const AUSZUG_INVESTMENT_LABEL = "инвестиция"

export function auszugAmountTone(signed: number) {
  return signed < 0 ? "text-red-600 dark:text-red-400" : "text-green-600 dark:text-green-400"
}

export function auszugDocumentMark(status: AuszugLineMatch["status"]) {
  return status === "matched" ? "✓" : ""
}

export function auszugDisplayDate(iso: string) {
  return dotted(iso)
}

export type AuszugDirection = "in" | "out"

export type AuszugLine = {
  id: string
  date: string
  amount: number
  signed: number
  direction: AuszugDirection
  counterparty: string
  purpose: string
  reference?: string
  private?: boolean
  investment?: boolean
  bank?: "commerzbank" | "paypal" | "first" | "revolut"
  column?: "lieferung" | "garten" | "printen"
}

export type AuszugReceipt = {
  id: string
  date: string
  dateRecognized: boolean
  gross: number
  seller: string
}

export type AuszugLineMatch = AuszugLine & {
  status: "matched" | "amount" | "open"
  receiptId: string
  note: string
}

export type AuszugReceiptMatch = {
  receiptId: string
  status: "matched" | "amount" | "open"
  lineId: string
  note: string
}

type HeaderMap = {
  date: number
  amount: number
  name: number | null
  purpose: number | null
  reference: number | null
}

export function decodeAuszugBytes(bytes: Uint8Array) {
  const utf8 = new TextDecoder("utf-8").decode(bytes)
  if (!utf8.includes("\uFFFD")) return repairAuszugText(utf8)
  return repairAuszugText(new TextDecoder("windows-1252").decode(bytes))
}

export function repairAuszugText(text: string) {
  if (!/[ÃÂâ]/.test(text)) return text
  const bytes = latin1Bytes(text) ?? encodeWindows1252(text)
  if (!bytes) return text
  const repaired = new TextDecoder("utf-8").decode(bytes)
  if (repaired.includes("\uFFFD")) return text
  if (/[€äöüÄÖÜß]/.test(repaired) || repaired.includes("für") || repaired.includes("Gebühr")) return repaired
  return text
}

export function parseAuszug(raw: string): AuszugLine[] {
  const rows = repairAuszugText(raw)
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((row) => row.trim())
    .filter(Boolean)
  if (rows.length === 0) return []
  const delimiter = detectDelimiter(rows.slice(0, 30).join("\n"))
  const table = rows.map((row) => splitCells(row, delimiter))
  const headerAt = table.findIndex((cells) => headerMap(cells) !== null)
  const found: Array<Omit<AuszugLine, "id">> = []
  if (headerAt >= 0) {
    const map = headerMap(table[headerAt])
    if (map) {
      for (const cells of table.slice(headerAt + 1)) {
        const line = lineFromMapped(cells, map)
        if (line) found.push(line)
      }
    }
  }
  if (found.length === 0) {
    let balance = openingBalance(rows)
    for (const row of rows) {
      const reference = referenceLine(row)
      if (reference && found.length > 0) {
        const last = found[found.length - 1]
        if (last && !last.reference) last.reference = reference
        continue
      }
      const cells = splitCells(row, delimiter)
      const positional = lineFromPositional(cells)
      if (positional) {
        found.push(positional)
        continue
      }
      const free = lineFromFreeText(row, balance)
      if (!free) continue
      found.push(free.line)
      if (free.balance != null) balance = free.balance
    }
  }
  const lines = (headerAt >= 0 && found.length > 0 ? found : dedupe(found)).filter((line) => !balanceBooking(line))
  return lines.map((line, index) => ({ ...line, id: `auszug-${line.date}-${index + 1}` }))
}

export function auszugBookingKey(line: Pick<AuszugLine, "date" | "signed" | "counterparty" | "purpose">) {
  return `${line.date}|${line.signed}|${line.counterparty}|${line.purpose}`
}

export function applyAuszugPrivate(lines: readonly AuszugLine[], id: string, value: boolean) {
  if (!id) return [...lines]
  return lines.map((line) => (line.id === id ? { ...line, private: value } : line))
}

export function preserveAuszugPrivate(previous: readonly AuszugLine[], incoming: readonly AuszugLine[]) {
  const marked = new Set(previous.filter((line) => line.private === true).map((line) => auszugBookingKey(line)))
  return incoming.map((line) => ({ ...line, private: marked.has(auszugBookingKey(line)) }))
}

export function auszugIsInvestment(line: Pick<AuszugLine, "signed" | "counterparty" | "purpose"> & { investment?: boolean }) {
  if (line.signed <= 0) return false
  if (line.investment === true) return true
  if (line.investment === false) return false
  return ownerDeposit(line)
}

export function applyAuszugInvestment(lines: readonly AuszugLine[], id: string, value: boolean) {
  if (!id) return [...lines]
  return lines.map((line) => (line.id === id ? { ...line, investment: value } : line))
}

export function preserveAuszugInvestment(previous: readonly AuszugLine[], incoming: readonly AuszugLine[]) {
  const kept = new Map(previous.filter((line) => line.investment === true || line.investment === false).map((line) => [auszugBookingKey(line), line.investment === true]))
  return incoming.map((line) => {
    const saved = kept.get(auszugBookingKey(line))
    if (saved === true || saved === false) return { ...line, investment: saved }
    return { ...line, investment: auszugIsInvestment(line) }
  })
}

function ownerDeposit(line: Pick<AuszugLine, "counterparty" | "purpose">) {
  const text = `${line.counterparty} ${line.purpose}`.toLowerCase()
  if (/zahlung von/.test(text) && /evgenii|evgeniy|isaulko|esaulko/.test(text) && /esaulko|isaulko/.test(text)) return true
  return /google pay/.test(text) && /einzahlung/.test(text) && /6504/.test(text)
}

export function auszugLineSelector(id: string) {
  return `[data-auszug-line="${id.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"]`
}

export function matchedAuszugLineId(lines: readonly AuszugLine[], receipts: readonly AuszugReceipt[]) {
  const recognized = receipts.filter((receipt) => receipt.dateRecognized && receipt.id)
  if (recognized.length === 0) return ""
  const matched = matchAuszug(lines, recognized)
  return matched.receipts.find((row) => row.status === "matched")?.lineId ?? ""
}

export function matchAuszug(lines: readonly AuszugLine[], receipts: readonly AuszugReceipt[]) {
  const pairs: Array<{ line: AuszugLine; receipt: AuszugReceipt; days: number }> = []
  for (const receipt of receipts) {
    const candidates = lines.filter((line) => {
      if (auszugIsInvestment(line)) return false
      if (!sameMoney(line.amount, receipt.gross)) return false
      return auszugSellerMatches(line, receipt.seller)
    })
    if (!receipt.dateRecognized) {
      if (candidates.length === 1) pairs.push({ line: candidates[0]!, receipt, days: 0 })
      continue
    }
    for (const line of candidates) {
      const days = daysBetween(line.date, receipt.date)
      if (days > AUSZUG_DATE_WINDOW_DAYS) continue
      pairs.push({ line, receipt, days })
    }
  }
  pairs.sort((left, right) => left.days - right.days || left.line.date.localeCompare(right.line.date))
  const usedLines = new Set<string>()
  const usedReceipts = new Set<string>()
  const byLine = new Map<string, AuszugReceipt>()
  for (const pair of pairs) {
    if (usedLines.has(pair.line.id) || usedReceipts.has(pair.receipt.id)) continue
    usedLines.add(pair.line.id)
    usedReceipts.add(pair.receipt.id)
    byLine.set(pair.line.id, pair.receipt)
  }

  const lineMatches: AuszugLineMatch[] = lines.map((line) => {
    const receipt = byLine.get(line.id)
    if (receipt) {
      return {
        ...line,
        status: "matched",
        receiptId: receipt.id,
        note: `Совпадает: ${receipt.seller || "чек"} ${formatMoney(receipt.gross)}`,
      }
    }
    const amount = receipts.find(
      (receipt) => !usedReceipts.has(receipt.id) && receipt.dateRecognized && sameMoney(line.amount, receipt.gross) && auszugSellerMatches(line, receipt.seller),
    )
    if (amount) {
      return {
        ...line,
        status: "amount",
        receiptId: amount.id,
        note: `Сумма ${formatMoney(line.amount)} есть, дата дальше ${AUSZUG_DATE_WINDOW_DAYS} дней`,
      }
    }
    return { ...line, status: "open", receiptId: "", note: "Нет документа" }
  })

  const receiptMatches: AuszugReceiptMatch[] = receipts.map((receipt) => {
    const line = lineMatches.find((item) => item.status === "matched" && item.receiptId === receipt.id)
    if (line) {
      return {
        receiptId: receipt.id,
        status: "matched",
        lineId: line.id,
        note: `Совпадает с проводкой ${dotted(line.date)}, ${formatMoney(line.signed)}`,
      }
    }
    if (!receipt.dateRecognized) {
      return { receiptId: receipt.id, status: "open", lineId: "", note: "Дата чека не распознана, сверка не закрыта" }
    }
    const amount = lines.find((line) => !usedLines.has(line.id) && sameMoney(line.amount, receipt.gross) && auszugSellerMatches(line, receipt.seller))
    if (amount) {
      return {
        receiptId: receipt.id,
        status: "amount",
        lineId: amount.id,
        note: `Сумма есть в Auszug ${dotted(amount.date)}, дата дальше ${AUSZUG_DATE_WINDOW_DAYS} дней`,
      }
    }
    return { receiptId: receipt.id, status: "open", lineId: "", note: "В Auszug нет такой проводки" }
  })

  return { lines: lineMatches, receipts: receiptMatches }
}

function lineFromMapped(cells: string[], map: HeaderMap): Omit<AuszugLine, "id"> | null {
  const date = parseDate(cells[map.date] ?? "")
  const money = parseMoney(cells[map.amount] ?? "")
  if (!date || !money) return null
  const purpose = map.purpose == null ? "" : (cells[map.purpose] ?? "")
  const name = map.name == null ? "" : (cells[map.name] ?? "")
  const reference = map.reference == null ? "" : (cells[map.reference] ?? "")
  return line(date, money.signed, name, purpose || name, reference)
}

function lineFromPositional(cells: string[]): Omit<AuszugLine, "id"> | null {
  if (cells.length < 2 || headerMap(cells)) return null
  const date = parseDate(cells[0] ?? "")
  const money = parseMoney(cells[1] ?? "")
  if (!date || !money) return null
  return line(date, money.signed, cells[2] ?? "", cells[3] ?? "")
}

function lineFromFreeText(row: string, previousBalance: number | null): { line: Omit<AuszugLine, "id">; balance: number | null } | null {
  if (headerMap(splitCells(row, ";")) || headerMap(splitCells(row, ","))) return null
  if (balanceOnlyRow(row)) return null
  const dateMatch = row.match(/\b(\d{1,2}\.\d{1,2}\.\d{2,4})\b/) ?? row.match(/\b(\d{4}-\d{2}-\d{2})\b/)
  if (!dateMatch?.[1]) return null
  const date = parseDate(dateMatch[1])
  if (!date) return null
  const withoutDate = row.replace(dateMatch[0], " ")
  const moneys = moneyMatches(withoutDate)
  if (moneys.length === 0) return null
  const payment = moneys[0]
  const trailing = moneys.length >= 2 ? moneys.at(-1) : null
  const money = payment?.[1] ? parseMoney(payment[1]) : null
  if (!money || !payment) return null
  const balance = trailing?.[1] ? parseMoney(trailing[1]) : null
  const signed = trailing && balance ? signedPayment(money.signed, Math.abs(balance.signed), previousBalance, withoutDate) : money.signed
  const rest = withoutDate
    .replace(payment[0], " ")
    .replace(trailing?.[0] ?? "", " ")
    .replace(/\bEUR\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim()
  if (!rest || balanceOnlyRow(rest)) return null
  return { line: line(date, signed, rest, ""), balance: balance ? Math.abs(balance.signed) : previousBalance }
}

function moneyMatches(row: string) {
  return [...row.matchAll(/(?:€\s*)?(-?\d{1,3}(?:\.\d{3})*,\d{2}-?|-?\d+\.\d{2})(?:\s*(?:€|EUR))?/gi)]
}

function signedPayment(amount: number, nextBalance: number, previousBalance: number | null, text: string) {
  const value = Math.abs(amount)
  if (amount < 0) return -value
  if (previousBalance != null) {
    const down = roundMoney(previousBalance - value)
    const up = roundMoney(previousBalance + value)
    if (Math.abs(down - nextBalance) < 0.02) return -value
    if (Math.abs(up - nextBalance) < 0.02) return value
  }
  return incomingText(text) ? value : -value
}

function incomingText(text: string) {
  return /zahlung von|gutschrift|geldeingang|einzahlung|eingang/i.test(text)
}

function openingBalance(rows: readonly string[]) {
  const at = rows.findIndex((row) => /eroeffnungssaldo|anfangssaldo|opening balance/.test(fold(row)))
  if (at < 0) return null
  for (const row of rows.slice(at, at + 4)) {
    const first = moneyMatches(row)[0]?.[1]
    const money = first ? parseMoney(first) : null
    if (money) return Math.abs(money.signed)
  }
  return null
}

function balanceOnlyRow(row: string) {
  const folded = fold(row)
  if (/generiert am/.test(folded)) return true
  if (/^datum\b/.test(folded) && /kontostand|geldausgang|geldeingang|guthaben/.test(folded)) return true
  if (/^(an:|von:|karte:|referenz:)/.test(folded)) return true
  return /\b(kontostand|saldo|guthaben|eroeffnungssaldo|schlusssaldo|anfangssaldo|endsaldo|balance)\b/.test(folded) && !/\d{1,2}\.\d{1,2}\.\d{2,4}/.test(row)
}

function balanceBooking(line: Omit<AuszugLine, "id">) {
  return balanceOnlyRow(`${line.counterparty} ${line.purpose}`)
}

function line(date: string, signed: number, counterparty: string, purpose: string, reference = ""): Omit<AuszugLine, "id"> {
  const booking: Omit<AuszugLine, "id"> = {
    date,
    amount: roundMoney(Math.abs(signed)),
    signed: roundMoney(signed),
    direction: signed < 0 ? "out" : "in",
    counterparty: clean(counterparty),
    purpose: clean(purpose),
  }
  const note = clean(reference)
  if (note) booking.reference = note
  return booking
}

function referenceLine(row: string) {
  const match = /^referenz:\s*(.+)$/i.exec(row.trim())
  return match?.[1] ? clean(match[1]) : ""
}

function dedupe(lines: Array<Omit<AuszugLine, "id">>) {
  const seen = new Set<string>()
  return lines.filter((line) => {
    const key = `${line.date}|${line.signed}|${line.counterparty}|${line.purpose}|${line.reference ?? ""}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

function detectDelimiter(sample: string) {
  const semi = sample.split(";").length
  const tab = sample.split("\t").length
  const comma = sample.split(",").length
  if (tab > semi && tab > comma && tab > 3) return "\t"
  if (comma > semi && comma > 3) return ","
  return ";"
}

function latin1Bytes(text: string) {
  const bytes: number[] = []
  for (const char of text) {
    const code = char.charCodeAt(0)
    if (code > 0xff) return null
    bytes.push(code)
  }
  return Uint8Array.from(bytes)
}

function encodeWindows1252(text: string) {
  const extra = new Map<number, number>([
    [0x20ac, 0x80], [0x201a, 0x82], [0x0192, 0x83], [0x201e, 0x84], [0x2026, 0x85], [0x2020, 0x86], [0x2021, 0x87],
    [0x02c6, 0x88], [0x2030, 0x89], [0x0160, 0x8a], [0x2039, 0x8b], [0x0152, 0x8c], [0x017d, 0x8e], [0x2018, 0x91],
    [0x2019, 0x92], [0x201c, 0x93], [0x201d, 0x94], [0x2022, 0x95], [0x2013, 0x96], [0x2014, 0x97], [0x02dc, 0x98],
    [0x2122, 0x99], [0x0161, 0x9a], [0x203a, 0x9b], [0x0153, 0x9c], [0x017e, 0x9e], [0x0178, 0x9f],
  ])
  const bytes: number[] = []
  for (const char of text) {
    const code = char.charCodeAt(0)
    if (code <= 0xff && (code < 0x80 || code > 0x9f)) bytes.push(code)
    else if (extra.has(code)) bytes.push(extra.get(code) ?? 0)
    else return null
  }
  return Uint8Array.from(bytes)
}

function splitCells(row: string, delimiter: string) {
  const cells: string[] = []
  let current = ""
  let quoted = false
  for (let index = 0; index < row.length; index += 1) {
    const char = row[index] ?? ""
    if (char === '"') {
      if (quoted && row[index + 1] === '"') {
        current += '"'
        index += 1
        continue
      }
      quoted = !quoted
      continue
    }
    if (!quoted && char === delimiter) {
      cells.push(current.trim())
      current = ""
      continue
    }
    current += char
  }
  cells.push(current.trim())
  return cells
}

function headerMap(cells: string[]): HeaderMap | null {
  const folded = cells.map((cell) => fold(cell))
  const date = find(folded, [/buchungstag/, /datum des beginns/, /^datum$/, /valutadatum/, /\bdate\b/])
  const amount = find(folded, [/betrag/, /geld ein/, /umsatz/, /\bamount\b/])
  if (date == null || amount == null) return null
  return {
    date,
    amount,
    name: find(folded, [/beguenstigter|zahlungspflichtiger/, /auftraggeber|empfaenger/, /^beschreibung$/, /^name$/]),
    purpose: find(folded, [/verwendungszweck/, /buchungstext/, /^kategorie$/]),
    reference: find(folded, [/^referenz$/, /^reference$/, /^referenznummer$/]),
  }
}

function find(cells: string[], patterns: RegExp[]) {
  for (const pattern of patterns) {
    const index = cells.findIndex((cell) => pattern.test(cell))
    if (index >= 0) return index
  }
  return null
}

function parseDate(raw: string) {
  const text = raw.trim()
  const iso = /^(\d{4})-(\d{2})-(\d{2})(?:[ T].*)?$/.exec(text)
  if (iso) return validDate(iso[1], iso[2], iso[3])
  const german = /^(\d{1,2})\.(\d{1,2})\.(\d{2,4})$/.exec(text)
  if (!german) return null
  const year = german[3].length === 2 ? (Number(german[3]) >= 70 ? `19${german[3]}` : `20${german[3]}`) : german[3]
  return validDate(year, german[2].padStart(2, "0"), german[1].padStart(2, "0"))
}

function validDate(year: string, month: string, day: string) {
  if (Number(month) < 1 || Number(month) > 12 || Number(day) < 1 || Number(day) > 31) return null
  return `${year}-${month}-${day}`
}

function parseMoney(raw: string) {
  let text = raw.trim().replace(/\s/g, "").replace(/€|eur/gi, "")
  if (!text) return null
  let negative = text.startsWith("-") || text.startsWith("−") || /-$/.test(text)
  text = text.replace(/^[+\-−]/, "").replace(/-$/, "")
  if (/^\d{1,3}(\.\d{3})+,\d{2}$/.test(text) || /^\d+,\d{2}$/.test(text)) {
    text = text.replaceAll(".", "").replace(",", ".")
  } else if (/^\d{1,3}(,\d{3})+\.\d{2}$/.test(text)) {
    text = text.replaceAll(",", "")
  }
  const value = Number(text)
  if (!Number.isFinite(value) || value === 0) return null
  return { signed: roundMoney(negative ? -Math.abs(value) : value) }
}

const SELLER_NOISE = new Set(["gmbh", "ag", "kg", "und", "the", "von", "to", "zahlung", "lastschrift", "ueberweisung", "rechnung", "eur", "euro", "karte", "paypal"])

export function auszugSellerMatches(line: Pick<AuszugLine, "counterparty" | "purpose">, seller: string) {
  const sellerTokens = nameTokens(seller)
  const lineTokens = nameTokens(`${line.counterparty} ${line.purpose}`)
  if (sellerTokens.length === 0 || lineTokens.length === 0) return false
  return sellerTokens.some((token) => lineTokens.some((other) => other === token || (Math.min(other.length, token.length) >= 5 && (other.includes(token) || token.includes(other)))))
}

function nameTokens(value: string) {
  return foldName(value)
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 3 && !SELLER_NOISE.has(token))
}

function foldName(value: string) {
  return value
    .toLowerCase()
    .replaceAll("ä", "ae")
    .replaceAll("ö", "oe")
    .replaceAll("ü", "ue")
    .replaceAll("ß", "ss")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
}

function sameMoney(left: number, right: number) {
  return Math.round(left * 100) === Math.round(Math.abs(right) * 100)
}

function daysBetween(left: string, right: string) {
  return Math.abs(dayNumber(left) - dayNumber(right))
}

function dayNumber(iso: string) {
  const [year, month, day] = iso.split("-").map(Number)
  return Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1) / 86400000
}

function fold(value: string) {
  return value
    .toLocaleLowerCase("de-DE")
    .replaceAll("ä", "ae")
    .replaceAll("ö", "oe")
    .replaceAll("ü", "ue")
    .replaceAll("ß", "ss")
}

function clean(value: string) {
  return value.replace(/\s+/g, " ").trim()
}

function roundMoney(value: number) {
  return Math.round(value * 100) / 100
}

function formatMoney(value: number) {
  return `${value.toFixed(2).replace(".", ",")} €`
}

function dotted(iso: string) {
  const [year, month, day] = iso.split("-")
  return `${day}.${month}.${year}`
}
