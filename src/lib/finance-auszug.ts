import { receiptCardGross } from "./bakery-split-display.ts"
import { isPaypalSummary, parsePaypalSummary } from "./paypal-fsr.ts"
import { normalizeReceiptSeller } from "./receipt-seller.ts"

export const AUSZUG_DATE_WINDOW_DAYS = 15
export const AUSZUG_FLASH_MS = 2500
export const AUSZUG_PRIVATE_LABEL = "Privat"
export const AUSZUG_INVESTMENT_LABEL = "Investition"
export const AUSZUG_PRINTEN_LABEL = "Printen-Ausgabe"
export const AUSZUG_BROETLI_LABEL = "Brötli-Ausgabe"
export const AUSZUG_SOFTWARE_LABEL = "Software"
export const AUSZUG_BETRIEBSAUSGABE_LABEL = "Betriebsausgabe"
export const AUSZUG_STORNO_LABEL = "Storno"
export const AUSZUG_CATEGORY_EMPTY_LABEL = "—"

export type AuszugCategory = "" | "investment" | "private" | "printen" | "broetli" | "software" | "betriebsausgabe" | "storno"

export const AUSZUG_CATEGORY_LABELS: Record<AuszugCategory, string> = {
  "": AUSZUG_CATEGORY_EMPTY_LABEL,
  investment: AUSZUG_INVESTMENT_LABEL,
  private: AUSZUG_PRIVATE_LABEL,
  printen: AUSZUG_PRINTEN_LABEL,
  broetli: AUSZUG_BROETLI_LABEL,
  software: AUSZUG_SOFTWARE_LABEL,
  betriebsausgabe: AUSZUG_BETRIEBSAUSGABE_LABEL,
  storno: AUSZUG_STORNO_LABEL,
}

export function auszugAmountTone(signed: number) {
  return signed < 0 ? "text-red-600 dark:text-red-400" : "text-green-600 dark:text-green-400"
}

export function auszugShownPurpose(line: { purpose?: string; counterparty?: string }) {
  const purpose = (line.purpose ?? "").trim()
  const name = (line.counterparty ?? "").trim()
  if (/^händler$/i.test(purpose) && name) return name
  return purpose || name || "—"
}

export function auszugAmountQuery(raw: string) {
  const money = parseMoney(raw)
  return money ? Math.abs(money.signed) : null
}

export function auszugLineMatchesAmount(line: Pick<AuszugLine, "amount" | "signed" | "purpose">, raw: string) {
  const query = raw.trim()
  if (!query) return true
  const amount = auszugAmountQuery(query)
  if (amount == null) return false
  if (sameMoney(line.amount, amount)) return true
  const split = auszugCardFeeSplit(line)
  return split != null && (sameMoney(split.payment, amount) || sameMoney(split.total, amount))
}

export function auszugDocumentMark(status: AuszugLineMatch["status"]) {
  return status === "matched" ? "✓" : ""
}

export function auszugDisplayDate(iso: string) {
  return dotted(iso)
}

export function auszugLongestCounterparty(lines: readonly { counterparty?: string }[]) {
  return lines.reduce((longest, line) => {
    const name = (line.counterparty ?? "").trim() || "—"
    return name.length > longest.length ? name : longest
  }, "—")
}

export function auszugNameColumnCh(lines: readonly { counterparty?: string }[]) {
  return Math.max(auszugLongestCounterparty(lines).length, 4)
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
  printenExpense?: boolean
  broetliExpense?: boolean
  softwareExpense?: boolean
  betriebsausgabeExpense?: boolean
  storno?: boolean
  bank?: "commerzbank" | "paypal" | "first" | "revolut"
  column?: "lieferung" | "garten" | "printen"
  bankLabel?: string
}

export type AuszugReceipt = {
  id: string
  date: string
  dateRecognized: boolean
  gross: number
  seller: string
  fileName?: string
  invoiceNumber?: string
  category?: string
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
  bank?: AuszugLine["bank"]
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

export function isFinanceAuszugTable(raw: string) {
  const text = repairAuszugText(raw)
  if (isPaypalSummary(text)) return true
  if (/buchungstag|verwendungszweck|wertstellung|auftragskonto/i.test(text)) return true
  if (/commerzbank|cobadeff|revolut|revolt21|first[\s-]*bank|fyrst|paypal/i.test(text)) return true
  return false
}

export function parseAuszug(raw: string): AuszugLine[] {
  const rows = repairAuszugText(raw)
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((row) => row.trim())
    .filter(Boolean)
  if (rows.length === 0) return []
  const paypal = parsePaypalSummary(repairAuszugText(raw))
  if (paypal.length > 0) {
    return paypal.map((line, index) => ({ ...line, id: `auszug-${line.date}-${index + 1}` }))
  }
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
    const seenRows = new Set<string>()
    for (const row of rows) {
      const reference = referenceLine(row)
      if (reference && found.length > 0) {
        const last = found[found.length - 1]
        if (last && !last.reference) last.reference = reference
        continue
      }
      if (seenRows.has(row)) continue
      seenRows.add(row)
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
  const lines = found.filter((line) => !balanceBooking(line))
  return lines.map((line, index) => ({ ...line, id: `auszug-${line.date}-${index + 1}` }))
}

export function auszugBookingKey(line: Pick<AuszugLine, "date" | "signed" | "counterparty" | "purpose">) {
  return `${line.date}|${line.signed}|${line.counterparty}|${line.purpose}`
}

export function projectAuszugLines(
  current: readonly AuszugLine[],
  sources: readonly { column: NonNullable<AuszugLine["column"]>; bank: NonNullable<AuszugLine["bank"]>; lines: readonly AuszugLine[] }[],
) {
  const wanted = new Map<string, number>()
  const samples = new Map<string, AuszugLine>()
  for (const source of sources) {
    const counts = new Map<string, number>()
    for (const line of source.lines) {
      const keyed = { ...line, column: source.column, bank: source.bank }
      const key = auszugSourceKey(keyed)
      counts.set(key, (counts.get(key) ?? 0) + 1)
      if (!samples.has(key)) samples.set(key, keyed)
    }
    for (const [key, count] of counts) wanted.set(key, Math.max(wanted.get(key) ?? 0, count))
  }
  const used = new Map<string, number>()
  const ranked = current.filter((line) => !auszugReferenceArtifact(line)).sort((left, right) => auszugStyleRank(left) - auszugStyleRank(right))
  const keep = new Set<string>()
  for (const line of ranked) {
    const key = auszugSourceKey(line)
    const need = wanted.get(key) ?? 0
    const have = used.get(key) ?? 0
    if (need > 0 && have < need) {
      used.set(key, have + 1)
      keep.add(line.id)
      continue
    }
    if (need > 0) continue
    const nextKey = auszugSourceKey({ ...line, date: auszugShiftDate(line.date, 1) })
    if ((wanted.get(nextKey) ?? 0) > 0) continue
    keep.add(line.id)
  }
  const projected = current.filter((line) => keep.has(line.id)).map((line) => {
    const donors = current.filter((other) => other.id !== line.id && auszugSameProjectedPayment(line, other))
    return donors.reduce((kept, donor) => copyAuszugMarks(kept, donor), line)
  })
  for (const [key, need] of wanted) {
    const have = projected.filter((line) => auszugSourceKey(line) === key).length
    const sample = samples.get(key)
    if (!sample) continue
    const donors = current.filter((line) => auszugSameProjectedPayment(sample, line))
    const marked = donors.reduce((kept, donor) => copyAuszugMarks(kept, donor), sample)
    for (let index = have; index < need; index += 1) {
      projected.push({ ...marked, id: `${sample.column}-${sample.date}-s${index + 1}` })
    }
  }
  return projected
}

function copyAuszugMarks(target: AuszugLine, donor: AuszugLine): AuszugLine {
  return {
    ...target,
    private: target.private === true || donor.private === true,
    investment: target.investment === true || donor.investment === true,
    printenExpense: target.printenExpense === true || donor.printenExpense === true,
    broetliExpense: target.broetliExpense === true || donor.broetliExpense === true,
    softwareExpense: target.softwareExpense === true || donor.softwareExpense === true,
    betriebsausgabeExpense: target.betriebsausgabeExpense === true || donor.betriebsausgabeExpense === true,
    storno: target.storno === true || donor.storno === true,
  }
}

function auszugSameProjectedPayment(left: AuszugLine, right: AuszugLine) {
  if (auszugSourceKey(left) === auszugSourceKey(right)) return true
  if ((left.column ?? "lieferung") !== (right.column ?? "lieferung")) return false
  if (left.signed !== right.signed) return false
  if (auszugPaymentName(left) !== auszugPaymentName(right)) return false
  return auszugDateShift(left.date, right.date) === 1 || auszugDateShift(right.date, left.date) === 1
}

function auszugSourceKey(line: Pick<AuszugLine, "date" | "signed" | "counterparty" | "purpose" | "column" | "bank">) {
  const column = line.column ?? "lieferung"
  const bank = line.bank ?? (column === "garten" ? "first" : column === "printen" ? "revolut" : "commerzbank")
  return `${column}|${bank}|${line.date}|${line.signed}|${auszugPaymentName(line)}`
}

function auszugStyleRank(line: Pick<AuszugLine, "counterparty" | "purpose">) {
  const style = auszugPurposeStyle(line)
  if (style === "pdf" || style === "consolidated") return 0
  if (style === "other") return 1
  return 2
}

export function collapseAuszugPaymentDupes(lines: readonly AuszugLine[]) {
  const next = lines.filter((line) => !auszugReferenceArtifact(line)).map((line) => ({ ...line }))
  const dropped = new Set<number>()
  mergeAuszugStyleGroups(next, dropped, 0)
  mergeAuszugStyleGroups(next, dropped, 1)
  return next.filter((_, index) => !dropped.has(index))
}

export function missingAuszugLines(
  current: readonly AuszugLine[],
  parsed: readonly AuszugLine[],
  column: NonNullable<AuszugLine["column"]>,
  bank: NonNullable<AuszugLine["bank"]>,
) {
  const sameBank = current.filter((line) => (line.column ?? "lieferung") === column && (line.bank ?? (column === "garten" ? "first" : column === "printen" ? "revolut" : "commerzbank")) === bank)
  const unusedExact = new Map<string, number>()
  for (const line of sameBank) {
    const key = auszugBookingKey(line)
    unusedExact.set(key, (unusedExact.get(key) ?? 0) + 1)
  }
  const unusedStyle = sameBank.map((line) => line)
  const usedIds = new Set(current.map((line) => line.id))
  const missing: AuszugLine[] = []
  parsed.forEach((line, index) => {
    const incoming = { ...line, column, bank }
    const styleAt = unusedStyle.findIndex((saved) => auszugSameBankPayment(saved, incoming))
    if (styleAt >= 0) {
      unusedStyle.splice(styleAt, 1)
      return
    }
    if (missing.some((saved) => auszugSameBankPayment(saved, incoming))) return
    const key = auszugBookingKey(incoming)
    const unused = unusedExact.get(key) ?? 0
    if (unused > 0) {
      unusedExact.set(key, unused - 1)
      return
    }
    let id = `${column}-${line.date}-r${index + 1}`
    while (usedIds.has(id)) id = `${id}x`
    usedIds.add(id)
    missing.push({ ...incoming, id })
  })
  return missing
}

function auszugPaymentName(line: Pick<AuszugLine, "counterparty" | "purpose">) {
  return (line.counterparty || line.purpose || "").trim().toLowerCase()
}

function auszugReferenceArtifact(line: Pick<AuszugLine, "counterparty" | "purpose">) {
  return /^referenz:/i.test((line.counterparty ?? "").trim()) || /^referenz:/i.test((line.purpose ?? "").trim())
}

function auszugPurposeStyle(line: Pick<AuszugLine, "counterparty" | "purpose">) {
  const purpose = (line.purpose ?? "").trim()
  if (!purpose) return "pdf"
  if (/^händler$/i.test(purpose)) return "consolidated"
  if (purpose.toLowerCase() === (line.counterparty ?? "").trim().toLowerCase()) return "start"
  return "other"
}

function auszugDayGap(left: string, right: string) {
  const start = Date.parse(`${left}T00:00:00Z`)
  const end = Date.parse(`${right}T00:00:00Z`)
  if (!Number.isFinite(start) || !Number.isFinite(end)) return Number.POSITIVE_INFINITY
  return Math.abs(start - end) / 86_400_000
}

function auszugSameBankPayment(left: AuszugLine, right: AuszugLine) {
  const leftColumn = left.column ?? "lieferung"
  const rightColumn = right.column ?? "lieferung"
  const leftBank = left.bank ?? (leftColumn === "garten" ? "first" : leftColumn === "printen" ? "revolut" : "commerzbank")
  const rightBank = right.bank ?? (rightColumn === "garten" ? "first" : rightColumn === "printen" ? "revolut" : "commerzbank")
  if (leftColumn !== rightColumn || leftBank !== rightBank) return false
  if (left.signed !== right.signed) return false
  if (auszugPaymentName(left) !== auszugPaymentName(right) || !auszugPaymentName(left)) return false
  const leftStyle = auszugPurposeStyle(left)
  const rightStyle = auszugPurposeStyle(right)
  if (leftStyle === rightStyle) return false
  const gap = auszugDayGap(left.date, right.date)
  if (gap === 0) return leftStyle !== "other" && rightStyle !== "other"
  if (leftStyle === "start" && rightStyle !== "start") return auszugDateShift(left.date, right.date) === 1
  if (rightStyle === "start" && leftStyle !== "start") return auszugDateShift(right.date, left.date) === 1
  return false
}

function auszugShiftDate(iso: string, days: number) {
  const stamp = Date.parse(`${iso}T00:00:00Z`)
  if (!Number.isFinite(stamp)) return iso
  return new Date(stamp + days * 86_400_000).toISOString().slice(0, 10)
}

function auszugDateShift(from: string, to: string) {
  const start = Date.parse(`${from}T00:00:00Z`)
  const end = Date.parse(`${to}T00:00:00Z`)
  if (!Number.isFinite(start) || !Number.isFinite(end)) return Number.NaN
  return (end - start) / 86_400_000
}

function mergeAuszugStyleGroups(lines: AuszugLine[], dropped: Set<number>, gap: 0 | 1) {
  for (let index = 0; index < lines.length; index += 1) {
    if (dropped.has(index)) continue
    const line = lines[index]!
    const style = auszugPurposeStyle(line)
    if (gap === 1 && style !== "start") continue
    const matchAt = lines.findIndex((other, otherIndex) => {
      if (otherIndex === index || dropped.has(otherIndex)) return false
      if (!auszugSameBankPayment(line, other)) return false
      return auszugDayGap(line.date, other.date) === gap
    })
    if (matchAt < 0) continue
    const keepAt = lines[index]!.date >= lines[matchAt]!.date ? index : matchAt
    const dropAt = keepAt === index ? matchAt : index
    lines[keepAt] = mergeAuszugPayment(lines[keepAt]!, lines[dropAt]!)
    dropped.add(dropAt)
  }
}

function mergeAuszugPayment(left: AuszugLine, right: AuszugLine) {
  const later = left.date >= right.date ? left : right
  const earlier = later === left ? right : left
  const completion = [left, right].find((line) => auszugPurposeStyle(line) !== "start") ?? later
  return {
    ...later,
    purpose: completion.purpose,
    counterparty: later.counterparty || earlier.counterparty,
    reference: later.reference || earlier.reference,
    private: later.private === true || earlier.private === true,
    investment: later.investment === true || earlier.investment === true,
    printenExpense: later.printenExpense === true || earlier.printenExpense === true,
    broetliExpense: later.broetliExpense === true || earlier.broetliExpense === true,
    softwareExpense: later.softwareExpense === true || earlier.softwareExpense === true,
    betriebsausgabeExpense: later.betriebsausgabeExpense === true || earlier.betriebsausgabeExpense === true,
    storno: later.storno === true || earlier.storno === true,
  }
}

export function auszugCardFeeSplit(line: Pick<AuszugLine, "signed" | "purpose">) {
  if (line.signed >= 0) return null
  const fee = cardFeeAmount(line.purpose ?? "")
  const total = roundMoney(Math.abs(line.signed))
  if (!fee || fee >= total) return null
  return { payment: roundMoney(total - fee), fee, total }
}

export function auszugReceiptFitsLine(line: Pick<AuszugLine, "amount" | "signed" | "purpose">, documentAmount: number) {
  if (sameMoney(line.amount, documentAmount)) return true
  const split = auszugCardFeeSplit(line)
  return split != null && sameMoney(split.payment, documentAmount)
}

function cardFeeAmount(purpose: string) {
  const match = /entgelt(?:\s+auslandseinsatz)?:?\s*(\d+(?:[.,]\d{1,2})?)\s*eur/i.exec(purpose)
  if (!match?.[1]) return 0
  const fee = Number(match[1].replace(",", "."))
  return Number.isFinite(fee) ? roundMoney(fee) : 0
}

export function preserveAuszugPrivate(previous: readonly AuszugLine[], incoming: readonly AuszugLine[]) {
  const marked = new Set(previous.filter((line) => line.private === true).map((line) => auszugBookingKey(line)))
  return incoming.map((line) => ({ ...line, private: marked.has(auszugBookingKey(line)) }))
}

export function auszugMarketplaceCredit(line: Pick<AuszugLine, "signed" | "counterparty" | "purpose"> & { reference?: string }) {
  if (line.signed <= 0) return false
  const text = `${line.counterparty} ${line.purpose} ${line.reference ?? ""}`.toLowerCase()
  return /\bamazon\b/.test(text) || /\bebay\b/.test(text) || /\bdhl\b/.test(text) || /deutsche\s*post/.test(text)
}

export function auszugShowsInvestmentControl(line: Pick<AuszugLine, "signed" | "counterparty" | "purpose"> & { reference?: string; investment?: boolean }) {
  return line.signed > 0
}

export function auszugIsInvestment(line: Pick<AuszugLine, "signed" | "counterparty" | "purpose"> & { reference?: string; investment?: boolean }) {
  if (line.signed <= 0) return false
  return line.investment === true
}

export function auszugCategory(line: Pick<AuszugLine, "private" | "investment" | "printenExpense" | "broetliExpense" | "softwareExpense" | "betriebsausgabeExpense" | "storno"> & { counterparty?: string; purpose?: string }): AuszugCategory {
  if (line.softwareExpense === true) return "software"
  if (line.printenExpense === true) return "printen"
  if (line.broetliExpense === true) return "broetli"
  if (line.private === true) return "private"
  if (line.investment === true) return "investment"
  if (line.storno === true) return "storno"
  if (line.betriebsausgabeExpense === true) return "betriebsausgabe"
  if (auszugKfzInsurance(line)) return "betriebsausgabe"
  return ""
}

export function auszugBetriebsausgabeExpenseLines<T extends Pick<AuszugLine, "signed" | "private" | "investment" | "printenExpense" | "broetliExpense" | "softwareExpense" | "betriebsausgabeExpense" | "storno"> & { counterparty?: string; purpose?: string }>(lines: readonly T[]) {
  return lines.filter((line) => line.signed < 0 && auszugCategory(line) === "betriebsausgabe")
}

export function isAuszugCategory(value: string): value is AuszugCategory {
  return value === "" || value === "investment" || value === "private" || value === "printen" || value === "broetli" || value === "software" || value === "betriebsausgabe" || value === "storno"
}

export function applyAuszugCategory(lines: readonly AuszugLine[], id: string, category: AuszugCategory) {
  if (!id) return [...lines]
  return lines.map((line) => (line.id === id ? withAuszugCategory(line, category) : line))
}

export function applyAuszugInvestment(lines: readonly AuszugLine[], id: string, value: boolean) {
  if (!id) return [...lines]
  return lines.map((line) => (line.id === id ? withAuszugCategory(line, value ? "investment" : auszugCategory(line) === "investment" ? "" : auszugCategory(line)) : line))
}

export function applyAuszugPrivate(lines: readonly AuszugLine[], id: string, value: boolean) {
  if (!id) return [...lines]
  return lines.map((line) => (line.id === id ? withAuszugCategory(line, value ? "private" : auszugCategory(line) === "private" ? "" : auszugCategory(line)) : line))
}

export function preserveAuszugInvestment(previous: readonly AuszugLine[], incoming: readonly AuszugLine[]) {
  return preserveAuszugCategory(previous, incoming)
}

export function preserveAuszugCategory(previous: readonly AuszugLine[], incoming: readonly AuszugLine[]) {
  const kept = new Map(previous.map((line) => [auszugBookingKey(line), auszugCategory(line)]))
  return incoming.map((line) => {
    const saved = kept.get(auszugBookingKey(line))
    if (saved === undefined) return withAuszugCategory(line, "")
    return withAuszugCategory(line, saved)
  })
}

function withAuszugCategory<T extends AuszugLine>(line: T, category: AuszugCategory): T {
  return {
    ...line,
    investment: category === "investment",
    private: category === "private",
    printenExpense: category === "printen",
    broetliExpense: category === "broetli",
    softwareExpense: category === "software",
    betriebsausgabeExpense: category === "betriebsausgabe",
    storno: category === "storno",
  }
}

export function auszugLineSelector(id: string) {
  return `[data-auszug-line="${id.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"]`
}

export function auszugDhlOrderDate(receipt: Pick<AuszugReceipt, "fileName" | "invoiceNumber">) {
  const source = `${receipt.invoiceNumber ?? ""} ${receipt.fileName ?? ""}`
  const match = source.match(/\bDOF-(\d{2})(\d{2})(\d{2})[A-Z0-9]+-\d{6,}\b/i)
  if (!match?.[1] || !match[2] || !match[3]) return ""
  return validDate(`20${match[1]}`, match[2], match[3]) ?? ""
}

export function auszugReceiptMatchDate(receipt: AuszugReceipt) {
  return auszugDhlOrderDate(receipt) || receipt.date
}

function auszugReceiptDateKnown(receipt: AuszugReceipt) {
  return Boolean(auszugDhlOrderDate(receipt)) || receipt.dateRecognized
}

export function matchedAuszugLineId(lines: readonly AuszugLine[], receipts: readonly AuszugReceipt[]) {
  const recognized = receipts.filter((receipt) => auszugReceiptDateKnown(receipt) && receipt.id)
  if (recognized.length === 0) return ""
  const matched = matchAuszug(lines, recognized)
  return matched.receipts.find((row) => row.status === "matched")?.lineId ?? ""
}

export function matchedAuszugLineIdForReceipt(lines: readonly AuszugLine[], receipts: readonly AuszugReceipt[], receiptId: string) {
  if (!receiptId) return ""
  const matched = matchAuszug(lines, receipts)
  return matched.receipts.find((row) => row.receiptId === receiptId && row.status === "matched")?.lineId ?? ""
}

export function matchAuszug(lines: readonly AuszugLine[], receipts: readonly AuszugReceipt[]) {
  const priced = receipts.map((receipt) => ({ ...receipt, gross: auszugReceiptMatchGross(receipts, receipt) }))
  const matched = matchAuszugParts(lines, priced)
  return spreadSplitReceiptMatches(receipts, matched)
}

function auszugReceiptMatchGross(receipts: readonly AuszugReceipt[], receipt: AuszugReceipt) {
  if (!receipt.category) return receipt.gross
  const rows = receipts.filter((row): row is AuszugReceipt & { category: string } => Boolean(row.category))
  const current = rows.find((row) => row.id === receipt.id)
  if (!current) return receipt.gross
  return receiptCardGross(rows, current)
}

function spreadSplitReceiptMatches(
  receipts: readonly AuszugReceipt[],
  matched: { lines: AuszugLineMatch[]; receipts: AuszugReceiptMatch[] },
) {
  const byId = new Map(receipts.map((receipt) => [receipt.id, receipt]))
  const receiptMatches = matched.receipts.map((row) => {
    if (row.status === "matched" || row.status === "amount") return row
    const receipt = byId.get(row.receiptId)
    if (!receipt?.category || auszugReceiptMatchGross(receipts, receipt) === receipt.gross) return row
    const sibling = matched.receipts.find((other) => {
      if (other.receiptId === row.receiptId || (other.status !== "matched" && other.status !== "amount")) return false
      const otherReceipt = byId.get(other.receiptId)
      return Boolean(otherReceipt?.category && sameSplitInvoice(receipt, otherReceipt))
    })
    if (!sibling) return row
    return { ...sibling, receiptId: row.receiptId }
  })
  return { lines: matched.lines, receipts: receiptMatches }
}

function sameSplitInvoice(left: AuszugReceipt, right: AuszugReceipt) {
  if (!left.category || !right.category) return false
  const leftFile = left.id.split(":")[0] ?? left.id
  const rightFile = right.id.split(":")[0] ?? right.id
  if (leftFile === rightFile) return true
  const leftNumber = (left.invoiceNumber ?? "").trim()
  const rightNumber = (right.invoiceNumber ?? "").trim()
  return Boolean(leftNumber && leftNumber === rightNumber && left.seller === right.seller)
}

function matchAuszugParts(lines: readonly AuszugLine[], receipts: readonly AuszugReceipt[]) {
  const pairs: Array<{ line: AuszugLine; receipt: AuszugReceipt; days: number }> = []
  for (const receipt of receipts) {
    const candidates = lines.filter((line) => {
      if (auszugIsInvestment(line)) return false
      if (!auszugReceiptFitsLine(line, receipt.gross)) return false
      return auszugSellerMatches(line, receipt.seller)
    })
    if (!auszugReceiptDateKnown(receipt)) {
      if (candidates.length === 1) pairs.push({ line: candidates[0]!, receipt, days: 0 })
      continue
    }
    const matchDate = auszugReceiptMatchDate(receipt)
    for (const line of candidates) {
      const days = daysBetween(line.date, matchDate)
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
      (receipt) => !usedReceipts.has(receipt.id) && auszugReceiptDateKnown(receipt) && auszugReceiptFitsLine(line, receipt.gross) && auszugSellerMatches(line, receipt.seller),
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
        bank: line.bank,
      }
    }
    if (!auszugReceiptDateKnown(receipt)) {
      return { receiptId: receipt.id, status: "open", lineId: "", note: "Дата чека не распознана, сверка не закрыта" }
    }
    const amount = lines.find((line) => !usedLines.has(line.id) && auszugReceiptFitsLine(line, receipt.gross) && auszugSellerMatches(line, receipt.seller))
    if (amount) {
      return {
        receiptId: receipt.id,
        status: "amount",
        lineId: amount.id,
        note: `Сумма есть в Auszug ${dotted(amount.date)}, дата дальше ${AUSZUG_DATE_WINDOW_DAYS} дней`,
        bank: amount.bank,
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
  return [...row.matchAll(/(?:€\s*)?(-?\d{1,3}(?:\.\d{3})*,\d{1,2}-?|-?\d+\.\d{1,2}|-?\d{1,3}(?:\.\d{3})+(?=\s*(?:€|EUR))|-?\d+(?=\s*(?:€|EUR)))(?:\s*(?:€|EUR))?/gi)]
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
  const date = find(folded, [/buchungstag/, /datum des abschlusses/, /completed date/, /datum des beginns/, /^datum$/, /valutadatum/, /started date/, /\bdate\b/])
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
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(text) || /^\d+(,\d{1,2})?$/.test(text)) {
    text = text.replaceAll(".", "").replace(",", ".")
  } else if (/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(text) || /^\d+\.\d{1,2}$/.test(text)) {
    text = text.replaceAll(",", "")
  } else {
    return null
  }
  const value = Number(text)
  if (!Number.isFinite(value)) return null
  const signed = roundMoney(negative ? -Math.abs(value) : value)
  return { signed: signed === 0 ? 0 : signed }
}

const SELLER_NOISE = new Set(["gmbh", "ag", "kg", "und", "the", "von", "to", "zahlung", "lastschrift", "ueberweisung", "rechnung", "eur", "euro", "karte", "paypal"])

export function auszugKfzInsurance(line: { counterparty?: string; purpose?: string }) {
  const text = foldName(`${line.counterparty ?? ""} ${line.purpose ?? ""}`)
  if (/wuertt\.?\s*versicherg|wuerttembergische\s+versicherung/.test(text)) return true
  if (/kfz[-\s]?versicherung|kraftfahrt[-\s]?versicherung/.test(text)) return true
  return /kraftfahrt/.test(text) && /versicher/.test(text)
}

export function auszugSellerMatches(line: Pick<AuszugLine, "counterparty" | "purpose">, seller: string) {
  const lineText = `${line.counterparty} ${line.purpose}`
  if (/x subscription|\bx corp\b/i.test(seller) && /grok\s*xai|\bxai\b/i.test(lineText)) return true
  const sellerOperator = phoneOperator(seller)
  const lineOperator = phoneOperator(lineText)
  if (sellerOperator && sellerOperator === lineOperator) return true
  const sellerTokens = nameTokens(normalizeReceiptSeller(seller) || seller)
  const lineTokens = nameTokens(lineText)
  if (sellerTokens.length === 0 || lineTokens.length === 0) return false
  return sellerTokens.some((token) => lineTokens.some((other) => other === token || (Math.min(other.length, token.length) >= 5 && (other.includes(token) || token.includes(other)))))
}

function phoneOperator(value: string) {
  const folded = foldName(value)
  if (/\bo2\b/.test(folded) || /telefonica/.test(folded)) return "telefonica"
  if (/telekom/.test(folded)) return "telekom"
  if (/vodafone/.test(folded)) return "vodafone"
  return ""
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
