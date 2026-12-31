import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import type { Invoice } from "./invoice-math.ts"
import {
  NO_CLIENT_EMAIL,
  invoiceRecipientEmail,
  sendOneSavedInvoice,
} from "./invoice-send-one.ts"

function invoice(partial: Partial<Invoice> & Pick<Invoice, "id" | "number" | "customerName">): Invoice {
  return {
    issuedOn: "2026-12-20",
    dueOn: "2026-12-29",
    periodFrom: "2026-12-01",
    periodTo: "2026-12-31",
    periodLabel: "декабрь 2026",
    customerLines: [],
    lines: [{ name: "Brötchen", quantity: 2, unitNet: 0.5, tax: 0.04, amount: 1 }],
    comment: "",
    source: "subscription",
    taxMode: "included",
    segment: "b2c",
    sentAt: null,
    ...partial,
  }
}

describe("one saved invoice send", () => {
  const cards = [
    { name: "Anna Beispiel", email: "anna@example.com" },
    { name: "Hotel Adler", email: "adler@example.com" },
    { name: "Ohne Post", email: "" },
  ]

  it("takes the email from that client's card", () => {
    assert.equal(
      invoiceRecipientEmail({ customerName: "Anna Beispiel" }, cards),
      "anna@example.com",
    )
    assert.equal(
      invoiceRecipientEmail({ customerName: "Rechnung GmbH", accountName: "Hotel Adler" }, cards),
      "adler@example.com",
    )
  })

  it("does not borrow another client's email", () => {
    assert.equal(invoiceRecipientEmail({ customerName: "Ohne Post" }, cards), "")
    assert.equal(invoiceRecipientEmail({ customerName: "Unbekannt" }, cards), "")
  })

  it("sends only that invoice to that card email and marks only that invoice", async () => {
    const target = invoice({ id: "inv-1", number: "R26-1901", customerName: "Anna Beispiel" })
    const other = invoice({ id: "inv-2", number: "R26-1902", customerName: "Hotel Adler", segment: "b2b" })
    const delivered: Array<{ to: string; id: string }> = []
    const marked: Array<{ id: string; email: string }> = []

    const result = await sendOneSavedInvoice({
      id: "inv-1",
      invoices: [target, other],
      subscribers: cards,
      deliver: async (to, item) => {
        delivered.push({ to, id: item.id })
        return { ok: true }
      },
      markSent: async (id, email) => {
        marked.push({ id, email })
      },
    })

    assert.equal(result.ok, true)
    if (!result.ok) return
    assert.equal(result.sentTo, "anna@example.com")
    assert.deepEqual(delivered, [{ to: "anna@example.com", id: "inv-1" }])
    assert.deepEqual(marked, [{ id: "inv-1", email: "anna@example.com" }])
  })

  it("does not send and says why when the card has no email", async () => {
    let delivered = 0
    let marked = 0
    const result = await sendOneSavedInvoice({
      id: "inv-3",
      invoices: [invoice({ id: "inv-3", number: "R26-1903", customerName: "Ohne Post" })],
      subscribers: cards,
      deliver: async () => {
        delivered += 1
        return { ok: true }
      },
      markSent: async () => {
        marked += 1
      },
    })

    assert.equal(result.ok, false)
    if (result.ok) return
    assert.equal(result.error, NO_CLIENT_EMAIL)
    assert.equal(delivered, 0)
    assert.equal(marked, 0)
  })

  it("does not send a missing invoice or a draft id", async () => {
    let delivered = 0
    const missing = await sendOneSavedInvoice({
      id: "missing",
      invoices: [invoice({ id: "inv-1", number: "R26-1901", customerName: "Anna Beispiel" })],
      subscribers: cards,
      deliver: async () => {
        delivered += 1
        return { ok: true }
      },
      markSent: async () => {},
    })
    const draft = await sendOneSavedInvoice({
      id: "draft",
      invoices: [invoice({ id: "inv-1", number: "R26-1901", customerName: "Anna Beispiel" })],
      subscribers: cards,
      deliver: async () => {
        delivered += 1
        return { ok: true }
      },
      markSent: async () => {},
    })

    assert.equal(missing.ok, false)
    assert.equal(draft.ok, false)
    if (!missing.ok) assert.equal(missing.error, "Счёт не найден.")
    if (!draft.ok) assert.equal(draft.error, "Счёт не найден.")
    assert.equal(delivered, 0)
  })

  it("does not mark the invoice when the letter fails", async () => {
    let marked = 0
    const result = await sendOneSavedInvoice({
      id: "inv-1",
      invoices: [invoice({ id: "inv-1", number: "R26-1901", customerName: "Anna Beispiel" })],
      subscribers: cards,
      deliver: async () => ({ ok: false, error: "Письмо не ушло." }),
      markSent: async () => {
        marked += 1
      },
    })

    assert.equal(result.ok, false)
    if (result.ok) return
    assert.equal(result.error, "Письмо не ушло.")
    assert.equal(marked, 0)
  })

  it("can send a B2B invoice and an Amazon invoice when the card has email", async () => {
    const delivered: string[] = []
    for (const item of [
      invoice({ id: "b2b-1", number: "R26-1910", customerName: "Hotel Adler", segment: "b2b" }),
      invoice({
        id: "amz-1",
        number: "R26-1911",
        customerName: "Anna Beispiel",
        source: "amazon",
      }),
    ]) {
      const result = await sendOneSavedInvoice({
        id: item.id,
        invoices: [item],
        subscribers: cards,
        deliver: async (_to, sent) => {
          delivered.push(sent.id)
          return { ok: true }
        },
        markSent: async () => {},
      })
      assert.equal(result.ok, true)
    }
    assert.deepEqual(delivered, ["b2b-1", "amz-1"])
  })

  it("puts the one-invoice button on a saved invoice and keeps the month button", () => {
    const board = readFileSync(new URL("../components/invoice-board.tsx", import.meta.url), "utf8")
    const actions = readFileSync(new URL("../app/(dashboard)/invoices/actions.ts", import.meta.url), "utf8")
    const invoices = readFileSync(new URL("./invoices.ts", import.meta.url), "utf8")
    const mail = readFileSync(new URL("./invoice-mail.ts", import.meta.url), "utf8")
    const compose = readFileSync(new URL("../app/(dashboard)/mail/compose-form.tsx", import.meta.url), "utf8")

    assert.match(board, /Отправить счёт/)
    assert.match(board, /sendSavedInvoice/)
    assert.match(board, /Отправить счета/)
    assert.match(board, /sendMonthlyInvoices\(mailing\.year, mailing\.month\)/)
    assert.equal(board.includes("window.confirm(`Отправить"), false)
    assert.equal(compose.includes("window.confirm"), false)
    assert.match(actions, /export async function sendSavedInvoice/)
    assert.match(actions, /requireOfficeSession/)
    assert.match(actions, /sendOneInvoice/)
    assert.match(invoices, /export async function sendOneInvoice/)
    assert.match(invoices, /deliverInvoice/)
    assert.match(mail, /sendTextMail/)
    assert.equal(invoices.includes("invoice.sentAt = new Date()"), false)
  })
})
