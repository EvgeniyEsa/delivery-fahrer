const OWNER_WHATSAPP = "4924195874000"

export function portalWhatsAppHref() {
  return `https://wa.me/${OWNER_WHATSAPP}`
}

export function orderWhatsAppText(input: {
  number: string | null
  dayLabel: string
  name: string
}) {
  const lines = ["Guten Tag, ich habe eine Frage zu meiner Bestellung."]
  const number = input.number?.trim() ?? ""
  if (number) lines.push(`Bestellnummer: ${number}`)
  const day = input.dayLabel.trim()
  if (day) lines.push(`Lieferdatum: ${day}`)
  const name = input.name.trim()
  if (name) lines.push(`Name: ${name}`)
  return lines.join("\n")
}

export function orderWhatsAppHref(input: {
  number: string | null
  dayLabel: string
  name: string
}) {
  return `https://wa.me/${OWNER_WHATSAPP}?text=${encodeURIComponent(orderWhatsAppText(input))}`
}
