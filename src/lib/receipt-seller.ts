const KNOWN: Array<{ name: string; pattern: RegExp }> = [
  { name: "Heidbüchel", pattern: /heidb|еедб/ },
  { name: "Kockartz", pattern: /kockartz/ },
  { name: "Moss", pattern: /\bmoss\b/ },
  { name: "Scherpel", pattern: /scherpel/ },
  { name: "Karton.eu", pattern: /karton\.?eu|ips\s*karton/ },
  { name: "Telefonica", pattern: /\bo2\b|telefonica/ },
  { name: "Telekom", pattern: /telekom/ },
  { name: "Vodafone", pattern: /vodafone/ },
]

export function normalizeReceiptSeller(seller: string) {
  const raw = String(seller ?? "").trim()
  if (!raw) return ""
  const folded = foldSeller(raw)
  for (const known of KNOWN) {
    if (known.pattern.test(folded)) return known.name
  }
  return raw.slice(0, 80)
}

export function sellerFromReceiptText(text: string) {
  const folded = foldSeller(text)
  for (const known of KNOWN) {
    if (known.pattern.test(folded)) return known.name
  }
  return ""
}

function foldSeller(value: string) {
  return value
    .toLocaleLowerCase("de-DE")
    .replaceAll("ä", "ae")
    .replaceAll("ö", "oe")
    .replaceAll("ü", "ue")
    .replaceAll("ß", "ss")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
}
