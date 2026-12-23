export function receiptInvoiceNumber(text: string, fileName = "") {
  const source = `${fileName}\n${text}`
  const scherpel = source.match(/VK-RE-(\d{2})-(\d+)/i)
  if (scherpel) return `VK-RE-${scherpel[1]}-${Number(scherpel[2])}`
  const kockartz = source.match(/\b(202\/\d{3,6}\/\d{3,6})\b/)
  if (kockartz) return kockartz[1]
  const sr = source.match(/\bSR\s*0*(\d{4,})\b/i) ?? fileName.match(/SR\s*0*(\d{4,})/i)
  if (sr) return `SR${Number(sr[1])}`
  const labeled = source.match(/(?:Rechnungsnummer|Rechnungs-Nr\.?|Rechnung(?:\s*Nr\.?)?)\s*[:.]?\s*(SR)?\s*(0*)(\d{4,})/i)
  if (labeled) return mossOrPlain(labeled[1], labeled[2], labeled[3])
  return ""
}

function mossOrPlain(prefix: string | undefined, zeros: string, digits: string) {
  if (prefix || zeros.length + digits.length >= 6) return `SR${Number(digits)}`
  return String(Number(digits))
}
