import type { Invoice } from "./invoice-math.ts"

export const NO_CLIENT_EMAIL = "На карточке клиента нет почты. Без адреса счёт не отправляется."

type CardEmail = { name: string; email: string }

type SendResult = { ok: true } | { ok: false; error: string }

export function invoiceRecipientEmail(
  invoice: { customerName: string; accountName?: string },
  subscribers: CardEmail[],
) {
  const emails = new Map<string, string>()
  for (const subscriber of subscribers) {
    const key = clientKey(subscriber.name)
    if (!subscriber.email || emails.has(key)) continue
    emails.set(key, subscriber.email)
  }
  return emails.get(clientKey(accountName(invoice))) ?? ""
}

export async function sendOneSavedInvoice(input: {
  id: string
  invoices: Invoice[]
  subscribers: CardEmail[]
  deliver: (to: string, invoice: Invoice) => Promise<SendResult>
  markSent: (id: string, email: string) => Promise<void>
}) {
  const id = input.id.trim()
  if (!id || id === "draft") return { ok: false as const, error: "Счёт не найден." }
  const invoice = input.invoices.find((entry) => entry.id === id)
  if (!invoice) return { ok: false as const, error: "Счёт не найден." }

  const email = invoiceRecipientEmail(invoice, input.subscribers)
  if (!email) return { ok: false as const, error: NO_CLIENT_EMAIL }

  const delivered = await input.deliver(email, invoice)
  if (!delivered.ok) return delivered

  await input.markSent(invoice.id, email)
  return { ok: true as const, sentTo: email }
}

function accountName(invoice: { customerName: string; accountName?: string }) {
  return (invoice.accountName || invoice.customerName).trim()
}

function clientKey(name: string) {
  return name.trim().toLocaleLowerCase("ru")
}
