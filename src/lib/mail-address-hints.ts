import { letterDisplayName, letterEmailAddress } from "./mail-sender.ts"

export type MailAddressHint = {
  email: string
  name: string
  source: "client" | "partner" | "letter"
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const SOURCE_RANK = { client: 0, partner: 1, letter: 2 }

export function collectMailAddressHints(input: {
  clients: Array<{ name: string; email: string }>
  partners: Array<{ name: string; email: string }>
  letters: Array<{ from: string }>
}): MailAddressHint[] {
  const byEmail = new Map<string, MailAddressHint>()
  for (const client of input.clients) addHint(byEmail, client.email, client.name, "client")
  for (const partner of input.partners) addHint(byEmail, partner.email, partner.name, "partner")
  for (const letter of input.letters) {
    addHint(byEmail, letterEmailAddress(letter.from), letterDisplayName(letter.from), "letter")
  }
  return [...byEmail.values()].sort((left, right) => left.email.localeCompare(right.email, "de"))
}

export function mailAddressHintsFor(hints: MailAddressHint[], query: string, limit = 8) {
  const needle = query.trim().toLocaleLowerCase("de")
  if (!needle) return []
  return hints
    .filter((hint) => hint.email.includes(needle) || hint.name.toLocaleLowerCase("de").includes(needle))
    .slice(0, limit)
}

function addHint(
  byEmail: Map<string, MailAddressHint>,
  rawEmail: string,
  rawName: string,
  source: MailAddressHint["source"],
) {
  const email = rawEmail.trim().toLowerCase()
  if (!EMAIL.test(email)) return
  const name = rawName.trim()
  const current = byEmail.get(email)
  if (!current || SOURCE_RANK[source] < SOURCE_RANK[current.source]) {
    byEmail.set(email, { email, name: name && name.toLowerCase() !== email ? name : current?.name || name, source })
    return
  }
  if (!current.name && name) current.name = name
}
