export function applyInvoiceSentMark(
  current: { sentAt?: string | null; sentTo?: string },
  sent: boolean,
  at: string,
  email: string,
) {
  if (!sent) return { sentAt: null, sentTo: "" }
  return { sentAt: at, sentTo: email || current.sentTo || "" }
}

export function invoiceReadyToSend(item: { email: string; sentAt: string | null }) {
  return Boolean(item.email) && !item.sentAt
}
