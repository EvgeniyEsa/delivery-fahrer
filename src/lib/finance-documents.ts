import type { AuszugLine } from "./finance-auszug.ts"

export function auszugYears(lines: readonly Pick<AuszugLine, "date">[]) {
  return [...new Set(lines.map((line) => Number(line.date.slice(0, 4))).filter((year) => Number.isInteger(year) && year > 0))].sort(
    (left, right) => left - right,
  )
}

export function dropAuszugYear<T extends Pick<AuszugLine, "date">>(lines: readonly T[], year: number) {
  if (!Number.isInteger(year)) return [...lines]
  const prefix = `${year}-`
  return lines.filter((line) => !line.date.startsWith(prefix))
}

export function auszugMonth(date: string) {
  return /^\d{4}-\d{2}/.test(date) ? date.slice(0, 7) : ""
}

export function auszugMonthGroups<T extends Pick<AuszugLine, "date">>(lines: readonly T[]) {
  const months = [...new Set(lines.map((line) => auszugMonth(line.date)).filter(Boolean))].sort()
  return months.map((month) => ({
    month,
    lines: lines.filter((line) => auszugMonth(line.date) === month),
  }))
}

export function auszugMonthLabel(month: string) {
  const names = ["январь", "февраль", "март", "апрель", "май", "июнь", "июль", "август", "сентябрь", "октябрь", "ноябрь", "декабрь"]
  const match = /^(\d{4})-(\d{2})$/.exec(month)
  const name = match ? names[Number(match[2]) - 1] : ""
  return name && match ? `${name} ${match[1]}` : month
}

function monthCounts(lines: readonly Pick<AuszugLine, "date">[]) {
  const counts = new Map<string, number>()
  for (const line of lines) {
    const month = auszugMonth(line.date)
    if (!month) continue
    counts.set(month, (counts.get(month) ?? 0) + 1)
  }
  return counts
}

export function auszugMonthsToReplace(
  incoming: readonly Pick<AuszugLine, "date">[],
  existing: readonly Pick<AuszugLine, "date">[],
) {
  const next = monthCounts(incoming)
  const have = monthCounts(existing)
  const max = Math.max(0, ...next.values())
  const months = new Set<string>()
  for (const [month, count] of next) {
    const stored = have.get(month) ?? 0
    if (stored === 0 || count === max || count * 2 >= stored) months.add(month)
  }
  return months
}

export function keepAuszugOutsideUpload<T extends Pick<AuszugLine, "date" | "bank" | "column">>(
  current: readonly T[],
  incoming: readonly Pick<AuszugLine, "date">[],
  column: NonNullable<AuszugLine["column"]>,
  bank: NonNullable<AuszugLine["bank"]>,
) {
  const sameBank = current.filter((line) => (line.column ?? "lieferung") === column && (line.bank ?? defaultAuszugBank(column)) === bank)
  const replace = auszugMonthsToReplace(incoming, sameBank)
  return current.filter((line) => {
    const lineColumn = line.column ?? "lieferung"
    const lineBank = line.bank ?? defaultAuszugBank(lineColumn)
    if (lineColumn !== column || lineBank !== bank) return true
    return !replace.has(auszugMonth(line.date))
  })
}

export function defaultAuszugBank(column: NonNullable<AuszugLine["column"]>): NonNullable<AuszugLine["bank"]> {
  if (column === "garten") return "first"
  if (column === "printen") return "revolut"
  return "commerzbank"
}

export function keepAuszugFilesOutsideUpload<T extends { column: string; bank: string; months: readonly string[] }>(
  files: readonly T[],
  column: string,
  bank: string,
  replaced: ReadonlySet<string>,
) {
  return files.filter((file) => {
    if (file.column !== column || file.bank !== bank) return true
    if (file.months.length === 0) return false
    return !file.months.every((month) => replaced.has(month))
  })
}

export function dropAuszugFile<
  TLine extends Pick<AuszugLine, "date" | "bank" | "column">,
  TFile extends { id: string; fileKey?: string; column: string; bank: string; months: readonly string[] },
>(lines: readonly TLine[], files: readonly TFile[], id: string) {
  const target = files.find((file) => file.id === id || file.fileKey === id)
  if (!target) return { lines: [...lines], files: [...files], removed: 0 }
  const keptFiles = files.filter((file) => file.id !== target.id && file.fileKey !== target.id)
  const stillCovered = new Set(
    keptFiles.filter((file) => file.column === target.column && file.bank === target.bank).flatMap((file) => [...file.months]),
  )
  const dropMonths = new Set(target.months.filter((month) => !stillCovered.has(month)))
  const keptLines = lines.filter((line) => {
    const lineColumn = line.column ?? "lieferung"
    const lineBank = line.bank ?? defaultAuszugBank(lineColumn)
    if (lineColumn !== target.column || lineBank !== target.bank) return true
    if (dropMonths.size === 0 && target.months.length === 0) {
      return keptFiles.some((file) => file.column === target.column && file.bank === target.bank)
    }
    return !dropMonths.has(auszugMonth(line.date))
  })
  return { lines: keptLines, files: keptFiles, removed: lines.length - keptLines.length }
}

export function dropAuszugFilesForYear<T extends { column: string; months: readonly string[] }>(
  files: readonly T[],
  year: number,
  column?: string,
) {
  const prefix = `${year}-`
  return files.filter((file) => {
    if (column && file.column !== column) return true
    if (file.months.length === 0) return false
    return !file.months.every((month) => month.startsWith(prefix))
  })
}

export function dropReceipt<T extends { id: string }>(rows: readonly T[], id: string) {
  if (!id) return [...rows]
  return rows.filter((row) => row.id !== id)
}
