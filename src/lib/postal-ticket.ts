const MAX_BYTES = 1_500_000
const DAY = /^\d{4}-\d{2}-\d{2}$/
const ORDER_ID = /^[A-Za-z0-9][A-Za-z0-9:_-]{0,80}$/

export function postalTicketName(day: string, orderId: string) {
  if (!DAY.test(day) || !ORDER_ID.test(orderId)) return null
  return `${day}/${orderId.replaceAll(":", "-")}.jpg`
}

export function postalTicketBytesOk(size: number) {
  return Number.isInteger(size) && size > 0 && size <= MAX_BYTES
}

export function postalTicketButtonVisible(postal: boolean) {
  return postal === true
}

export function postalTicketSrc(day: string, orderId: string) {
  if (!postalTicketName(day, orderId)) return null
  return `/postal-ticket?day=${encodeURIComponent(day)}&order=${encodeURIComponent(orderId)}`
}
