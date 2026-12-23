import type { SummarySheet } from "./note-pdf.ts"

export type MonthOrderSheetColumn = {
  key: string
  name: string
}

export type MonthOrderSheetDay = {
  day: string
  address: string
  quantities: Record<string, number>
}

export type MonthOrderSheetChange = {
  day: string
  address: string
  text: string
}

const WEEKDAYS = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"]

export function describeQuantityChanges(
  before: Array<{ name: string; quantity: number }>,
  after: Array<{ name: string; quantity: number }>,
) {
  const names: string[] = []
  for (const line of [...before, ...after]) {
    const name = line.name.trim()
    if (name && !names.includes(name)) names.push(name)
  }
  return names.flatMap((name) => {
    const from = quantityOf(before, name)
    const to = quantityOf(after, name)
    if (from === to) return []
    return [`${name} ${from} -> ${to}`]
  })
}

export function monthOrderSummarySheet(input: {
  customer: string
  from: string
  to: string
  columns: MonthOrderSheetColumn[]
  days: MonthOrderSheetDay[]
  changes: MonthOrderSheetChange[]
}): SummarySheet {
  const severalAddresses = new Set(input.days.map((day) => day.address.trim()).filter(Boolean)).size > 1
  const lines = input.days.map((day) => ({
    date: dateLabel(day.day, severalAddresses ? day.address : ""),
    quantities: input.columns.map((column) => {
      const quantity = day.quantities[column.key] ?? 0
      return quantity > 0 ? String(quantity) : ""
    }),
  }))
  const changes = input.changes.filter((change) => change.text.trim())
  const note =
    changes.length === 0
      ? "Keine Änderungen."
      : ["Änderungen:", ...changes.map((change) => changeLine(change, severalAddresses))].join("\n")
  return {
    customer: input.customer.trim() || "Kunde",
    period: `${dotDate(input.from)} – ${dotDate(input.to)}`,
    columns: input.columns.map((column) => column.name),
    lines,
    footers: [
      {
        label: "Stück",
        values: input.columns.map((column) =>
          String(input.days.reduce((sum, day) => sum + (day.quantities[column.key] ?? 0), 0)),
        ),
      },
    ],
    total: `${input.days.length} ${input.days.length === 1 ? "Tag" : "Tage"}`,
    note,
  }
}

function changeLine(change: MonthOrderSheetChange, severalAddresses: boolean) {
  const place = severalAddresses && change.address.trim() ? ` · ${change.address.trim()}` : ""
  return `${dotDate(change.day)}${place}: ${change.text.trim()}`
}

function dateLabel(isoDate: string, address: string) {
  const weekday = weekdayShort(isoDate)
  const place = address.trim() ? ` · ${address.trim()}` : ""
  return `${dotDate(isoDate)}${weekday ? ` ${weekday}` : ""}${place}`
}

function quantityOf(lines: Array<{ name: string; quantity: number }>, name: string) {
  return lines.reduce((sum, line) => (line.name.trim() === name ? sum + line.quantity : sum), 0)
}

function dotDate(isoDate: string) {
  const [year, month, day] = isoDate.split("-")
  if (!year || !month || !day) return isoDate
  return `${day}.${month}.${year}`
}

function weekdayShort(isoDate: string) {
  const [year, month, day] = isoDate.split("-").map(Number)
  if (!year || !month || !day) return ""
  const date = new Date(Date.UTC(year, month - 1, day))
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return ""
  return WEEKDAYS[date.getUTCDay()] ?? ""
}
