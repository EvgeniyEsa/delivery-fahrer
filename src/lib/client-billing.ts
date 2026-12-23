import { mkdir, writeFile } from "node:fs/promises"
import path from "node:path"

import { localDataPath } from "./local-data-dir.ts"
import { readDataText, writeDataText } from "./stored-json.ts"

const NAME = "client-billing.json"
const FILE = localDataPath(NAME)

export type InvoiceRecipient = "person" | "company"

export type ClientBilling = {
  subscriberId: string
  contact: string
  company: string
  deliveryAddress: string
  billingAddress: string
  phone: string
  email: string
  recipient: InvoiceRecipient
}

export type ClientBillingInput = {
  contact: string
  company: string
  deliveryAddress: string
  billingAddress: string
  phone: string
  email: string
  recipient: string
}

type Store = Record<string, ClientBilling>

export function emptyClientBilling(subscriber: {
  id: string
  name: string
  address: string
  phone: string
  email: string
}): ClientBilling {
  return {
    subscriberId: subscriber.id,
    contact: subscriber.name.trim(),
    company: "",
    deliveryAddress: subscriber.address.trim(),
    billingAddress: "",
    phone: subscriber.phone.trim(),
    email: subscriber.email.trim(),
    recipient: "person",
  }
}

export function normalizeClientBilling(
  subscriberId: string,
  input: ClientBillingInput,
): { ok: true; billing: ClientBilling } | { ok: false; error: string } {
  const contact = clean(input.contact, 120)
  const company = clean(input.company, 120)
  const deliveryAddress = clean(input.deliveryAddress, 240)
  const billingAddress = clean(input.billingAddress, 240)
  const phone = clean(input.phone, 40)
  const email = clean(input.email, 120)
  const recipient = input.recipient === "company" ? "company" : "person"
  if (!subscriberId) return { ok: false, error: "Dieses Konto ist ungültig." }
  if (!contact) return { ok: false, error: "Bitte einen Namen eintragen." }
  if (!deliveryAddress) return { ok: false, error: "Bitte die Lieferadresse eintragen." }
  if (recipient === "company" && !company) {
    return { ok: false, error: "Bitte den Firmennamen eintragen." }
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: "Bitte eine gültige E-Mail eintragen." }
  }
  return {
    ok: true,
    billing: {
      subscriberId,
      contact,
      company,
      deliveryAddress,
      billingAddress,
      phone,
      email,
      recipient,
    },
  }
}

export function invoiceRecipientName(
  subscriberName: string,
  billing: ClientBilling | null | undefined,
) {
  if (billing?.recipient === "company" && billing.company.trim()) return billing.company.trim()
  const contact = billing?.contact.trim()
  return contact || subscriberName.trim()
}

export function invoiceAddressText(
  subscriberAddress: string,
  billing: ClientBilling | null | undefined,
) {
  const billingAddress = billing?.billingAddress.trim()
  if (billingAddress) return billingAddress
  const delivery = billing?.deliveryAddress.trim()
  return delivery || subscriberAddress.trim()
}

export function billingForCards(
  store: Store,
  cards: Array<{ id: string }>,
): ClientBilling | null {
  for (const card of cards) {
    const billing = store[card.id]
    if (billing) return billing
  }
  return null
}

export function invoiceAccountName(invoice: { customerName: string; accountName?: string }) {
  return (invoice.accountName || invoice.customerName).trim()
}

export function invoiceBelongsToClient(
  invoice: { customerName: string; accountName?: string; subscriberId?: string },
  subscriber: { id: string; name: string },
  billing?: ClientBilling | null,
) {
  if (invoice.subscriberId && invoice.subscriberId === subscriber.id) return true
  const account = invoiceAccountName(invoice)
  if (sameName(account, subscriber.name)) return true
  if (sameName(invoice.customerName, subscriber.name)) return true
  const company = billing?.company.trim()
  return Boolean(company && sameName(invoice.customerName, company))
}

export function parseClientBillingStore(raw: string | null): Store {
  if (!raw) return {}
  try {
    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {}
    const store: Store = {}
    for (const [id, value] of Object.entries(parsed)) {
      const billing = readBilling(id, value)
      if (billing) store[id] = billing
    }
    return store
  } catch {
    return {}
  }
}

export function withClientBilling(store: Store, ids: string[], billing: ClientBilling): Store {
  const next = { ...store }
  for (const id of ids) {
    if (!id) continue
    next[id] = { ...billing, subscriberId: id }
  }
  return next
}

export async function readClientBillingStore(): Promise<Store> {
  try {
    return parseClientBillingStore(await readDataText(NAME))
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error ? error.code : ""
    if (code === "ENOENT") return {}
    throw error
  }
}

export async function readClientBilling(subscriberId: string) {
  const store = await readClientBillingStore()
  return store[subscriberId] ?? null
}

export async function saveClientBilling(ids: string[], billing: ClientBilling) {
  const store = withClientBilling(await readClientBillingStore(), ids, billing)
  const body = `${JSON.stringify(store, null, 2)}\n`
  const remote = await writeDataText(NAME, body)
  let local = false
  try {
    await mkdir(path.dirname(FILE), { recursive: true })
    await writeFile(FILE, body)
    local = true
  } catch {
    local = false
  }
  if (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_SERVICE_ROLE_KEY) return remote
  return remote || local
}

function readBilling(id: string, value: unknown): ClientBilling | null {
  if (!id || !value || typeof value !== "object") return null
  const item = value as Partial<ClientBilling>
  const contact = clean(String(item.contact ?? ""), 120)
  const deliveryAddress = clean(String(item.deliveryAddress ?? ""), 240)
  if (!contact || !deliveryAddress) return null
  return {
    subscriberId: id,
    contact,
    company: clean(String(item.company ?? ""), 120),
    deliveryAddress,
    billingAddress: clean(String(item.billingAddress ?? ""), 240),
    phone: clean(String(item.phone ?? ""), 40),
    email: clean(String(item.email ?? ""), 120),
    recipient: item.recipient === "company" ? "company" : "person",
  }
}

function clean(value: string, max: number) {
  return value.replace(/\s+/g, " ").trim().slice(0, max)
}

function sameName(left: string, right: string) {
  return left.trim().toLocaleLowerCase("ru") === right.trim().toLocaleLowerCase("ru")
}
