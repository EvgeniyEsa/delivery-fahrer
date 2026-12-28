import { bakeryOrderTableHtml } from "./bakery-mail-table.ts"

export const DAY_MAIL_FROM = "bestellungen@broetli.com"

type DayLine = { name: string; quantity: number }
type DaySection = { day: string; lines: DayLine[] }
type DayBakery = { bakery: string; sections: DaySection[] }

export function combineDayOrderLetter(parts: DayBakery[], orderDay: string, subjectDay: string) {
  const orderedOn = dottedDate(orderDay)
  const textBlocks = parts.flatMap((part) =>
    part.sections.flatMap((section) => [
      `Bestelldatum: ${orderedOn}`,
      `Lieferdatum: ${dottedDate(section.day)}`,
      "",
      part.bakery,
      "",
      "Produkt\tMenge",
      ...section.lines.map((line) => `${line.name}\t${line.quantity}`),
      "",
    ]),
  )
  const htmlBlocks = parts
    .flatMap((part) =>
      part.sections.map(
        (section) => `<p>Bestelldatum: ${escapeHtml(orderedOn)}<br>Lieferdatum: ${escapeHtml(dottedDate(section.day))}</p>
<p><strong>${escapeHtml(part.bakery)}</strong></p>
${bakeryOrderTableHtml(section.lines)}`,
      ),
    )
    .join("")
  return {
    subject: `Bestellung für morgen ${dottedDate(subjectDay)}`,
    text: ["Guten Tag,", "", "anbei unsere Bestellung.", "", ...textBlocks, "Herzlichen Grüßen,", "Evgenii"].join("\n"),
    html: `<p>Guten Tag,</p><p>anbei unsere Bestellung.</p>${htmlBlocks}<p>Herzlichen Grüßen,<br>Evgenii</p>`,
  }
}

export function bakeryDayOrderLetter(part: DayBakery & { email: string }, orderDay: string, subjectDay: string) {
  const targets = dayMailTargets([part.email])
  if (!targets) return null
  const letter = combineDayOrderLetter([{ bakery: part.bakery, sections: part.sections }], orderDay, subjectDay)
  return { bakery: part.bakery, ...letter, ...targets }
}

export function dayMailTargets(emails: string[]) {
  const bcc = [...new Set(emails.map((item) => item.trim()).filter(Boolean))]
  if (bcc.length === 0) return null
  return { to: DAY_MAIL_FROM, bcc }
}

function dottedDate(isoDate: string) {
  const [year, month, day] = isoDate.split("-")
  if (!year || !month || !day) return isoDate
  return `${day}.${month}.${year}`
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
}
