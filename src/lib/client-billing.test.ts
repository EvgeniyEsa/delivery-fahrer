import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import {
  billingForCards,
  emptyClientBilling,
  invoiceAddressText,
  invoiceBelongsToClient,
  invoiceRecipientName,
  normalizeClientBilling,
  parseClientBillingStore,
  withClientBilling,
} from "./client-billing.ts"

const person = {
  id: "b2c-1",
  name: "Christin Beispiel",
  address: "Aachener Straße 236, 52249 Eschweiler",
  phone: "",
  email: "",
}

describe("client billing settings", () => {
  it("lets a private client and a company client save the same invoice details", () => {
    const saved = normalizeClientBilling(person.id, {
      contact: person.name,
      company: "Elektroteam Schönenborn",
      deliveryAddress: person.address,
      billingAddress: "Aachener Straße 236, 52249 Eschweiler",
      phone: "02403 000000",
      email: "buero@example.com",
      recipient: "company",
    })
    assert.equal(saved.ok, true)
    if (!saved.ok) return
    assert.equal(invoiceRecipientName(person.name, saved.billing), "Elektroteam Schönenborn")
    assert.equal(invoiceAddressText(person.address, saved.billing), person.address)

    const business = normalizeClientBilling("b2b-1", {
      contact: "Büro",
      company: "Landhaus",
      deliveryAddress: "Hof 1, 52078 Aachen",
      billingAddress: "",
      phone: "",
      email: "",
      recipient: "company",
    })
    assert.equal(business.ok, true)
    if (!business.ok) return
    assert.equal(invoiceRecipientName("Landhaus", business.billing), "Landhaus")
    assert.equal(invoiceAddressText("Hof 1, 52078 Aachen", business.billing), "Hof 1, 52078 Aachen")
  })

  it("keeps the personal name when the client does not bill the company", () => {
    const billing = emptyClientBilling(person)
    assert.equal(invoiceRecipientName(person.name, billing), person.name)
    assert.equal(
      invoiceRecipientName(person.name, { ...billing, company: "Elektroteam Schönenborn", recipient: "person" }),
      person.name,
    )
  })

  it("rejects a company invoice without a company name", () => {
    const saved = normalizeClientBilling(person.id, {
      contact: person.name,
      company: "",
      deliveryAddress: person.address,
      billingAddress: "",
      phone: "",
      email: "",
      recipient: "company",
    })
    assert.equal(saved.ok, false)
  })

  it("still finds the invoice after it is printed to the company", () => {
    const billing = {
      ...emptyClientBilling(person),
      company: "Elektroteam Schönenborn",
      recipient: "company" as const,
    }
    assert.equal(
      invoiceBelongsToClient(
        { customerName: "Elektroteam Schönenborn", accountName: person.name, subscriberId: person.id },
        person,
        billing,
      ),
      true,
    )
    assert.equal(
      invoiceBelongsToClient({ customerName: person.name }, person, billing),
      true,
    )
    assert.equal(
      invoiceBelongsToClient({ customerName: "Andere Firma" }, person, billing),
      false,
    )
  })

  it("stores the same billing data for every card of one client", () => {
    const billing = {
      ...emptyClientBilling(person),
      company: "Elektroteam Schönenborn",
      recipient: "company" as const,
    }
    const store = withClientBilling({}, ["b2c-1", "b2c-2"], billing)
    assert.equal(billingForCards(store, [{ id: "b2c-2" }])?.company, "Elektroteam Schönenborn")
    assert.equal(parseClientBillingStore(JSON.stringify(store))["b2c-1"]?.recipient, "company")
  })

  it("adds Einstellungen for both B2C and B2B cabinets and uses the saved recipient on invoices", () => {
    const menu = readFileSync(new URL("../components/order-documents-menu.tsx", import.meta.url), "utf8")
    const invoices = readFileSync(new URL("./invoices.ts", import.meta.url), "utf8")
    const abo = readFileSync(new URL("../app/abo/[token]/einstellungen/page.tsx", import.meta.url), "utf8")
    const order = readFileSync(new URL("../app/order/[token]/einstellungen/page.tsx", import.meta.url), "utf8")
    const aboInvoices = readFileSync(new URL("../app/abo/[token]/rechnungen/page.tsx", import.meta.url), "utf8")
    const orderInvoices = readFileSync(new URL("../app/order/[token]/rechnungen/page.tsx", import.meta.url), "utf8")
    assert.match(menu, /Einstellungen/)
    assert.match(menu, /einstellungen/)
    assert.match(abo, /segment !== "b2c"/)
    assert.match(order, /portalByToken/)
    assert.match(invoices, /invoiceRecipientName/)
    assert.match(invoices, /accountName/)
    assert.match(aboInvoices, /invoiceBelongsToClient/)
    assert.match(orderInvoices, /invoiceBelongsToClient/)
    const aboOrder = readFileSync(new URL("../app/abo/[token]/page.tsx", import.meta.url), "utf8")
    const b2bOrder = readFileSync(new URL("../app/order/[token]/page.tsx", import.meta.url), "utf8")
    assert.match(aboOrder, /Rechnung an/)
    assert.match(b2bOrder, /Rechnung an/)
  })
})
