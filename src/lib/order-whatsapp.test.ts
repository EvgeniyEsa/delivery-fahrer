import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { orderWhatsAppHref, orderWhatsAppText, portalWhatsAppHref } from "./order-whatsapp.ts"

const order = {
  number: "26/352",
  dayLabel: "Freitag, 19. Dezember",
  name: "Maria Kehren",
}

describe("WhatsApp button on the order page", () => {
  it("opens the owner number +49 241 95874000 without spaces", () => {
    const href = orderWhatsAppHref(order)
    assert.equal(href.startsWith("https://wa.me/4924195874000?text="), true)
    assert.equal(href.includes(" "), false)
    assert.equal(href.includes("+"), false)
  })

  it("puts the order number, delivery date and client name into the German text", () => {
    const text = orderWhatsAppText(order)
    assert.equal(
      text,
      [
        "Guten Tag, ich habe eine Frage zu meiner Bestellung.",
        "Bestellnummer: 26/352",
        "Lieferdatum: Freitag, 19. Dezember",
        "Name: Maria Kehren",
      ].join("\n"),
    )
    const href = orderWhatsAppHref(order)
    const textParam = new URL(href).searchParams.get("text")
    assert.equal(textParam, text)
  })

  it("leaves the order number out when the day has no slip yet", () => {
    const text = orderWhatsAppText({ ...order, number: null })
    assert.equal(text.includes("Bestellnummer"), false)
    assert.equal(text.includes("Lieferdatum: Freitag, 19. Dezember"), true)
    assert.equal(text.includes("Name: Maria Kehren"), true)
  })

  it("opens the same owner chat from the portal menu", () => {
    assert.equal(portalWhatsAppHref(), "https://wa.me/4924195874000")
    assert.equal(orderWhatsAppHref(order).startsWith(portalWhatsAppHref()), true)
  })

  it("keeps an umlaut in the name inside the link", () => {
    const href = orderWhatsAppHref({ ...order, name: "Brötli Café" })
    assert.equal(new URL(href).searchParams.get("text")?.includes("Brötli Café"), true)
  })
})
