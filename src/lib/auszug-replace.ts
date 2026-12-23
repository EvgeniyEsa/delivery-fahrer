import { auszugMonthLabel } from "./finance-documents.ts"

export type AuszugReplacement = {
  column: string
  bank: string
  months: string[]
  previousName: string
  previousId: string
  replacedAt: string
  replacedBy: string
}

export function auszugReplacementNote(input: { months: readonly string[]; previousName: string; replacedAt: string }) {
  const months = input.months.map(auszugMonthLabel).join(", ")
  const day = berlinDay(input.replacedAt)
  return `${months}: прежняя выписка «${input.previousName}» заменена ${day} более полной`
}

export function auszugReplacementsForUpload(input: {
  files: readonly { id: string; fileName: string; column: string; bank: string; months: readonly string[] }[]
  kept: readonly { id: string }[]
  replaced: ReadonlySet<string>
  column: string
  bank: string
  replacedAt: string
  replacedBy: string
}): AuszugReplacement[] {
  const kept = new Set(input.kept.map((file) => file.id))
  return input.files.flatMap((file) => {
    if (file.column !== input.column || file.bank !== input.bank) return []
    if (kept.has(file.id)) return []
    const months = file.months.filter((month) => input.replaced.has(month))
    if (months.length === 0) return []
    return [
      {
        column: file.column,
        bank: file.bank,
        months,
        previousName: file.fileName,
        previousId: file.id,
        replacedAt: input.replacedAt,
        replacedBy: input.replacedBy,
      },
    ]
  })
}

function berlinDay(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ""
  return new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", day: "2-digit", month: "2-digit", year: "numeric" }).format(date)
}
