import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { collectMailAddressHints, mailAddressHintsFor } from "./mail-address-hints.ts"

const form = readFileSync(new URL("../app/(dashboard)/mail/compose-form.tsx", import.meta.url), "utf8")
const office = readFileSync(new URL("../app/(dashboard)/mail/page.tsx", import.meta.url), "utf8")
const printen = readFileSync(new URL("../app/printen/mail/page.tsx", import.meta.url), "utf8")

const hints = collectMailAddressHints({
  clients: [
    { name: "Hotel Mykonos", email: "Info@Hotel-Mykonos.de" },
    { name: "Без почты", email: "" },
    { name: "Битый", email: "not-an-email" },
  ],
  partners: [
    { name: "Heidbüchel", email: "bakery@heidbuechel.example" },
    { name: "Moss", email: "" },
  ],
  letters: [
    { from: "Ada Lovelace <ada@example.com>" },
    { from: "Hotel Mykonos <info@hotel-mykonos.de>" },
    { from: "broken" },
  ],
})

describe("mail address hints", () => {
  it("keeps client, partner and letter emails and drops empty or broken ones", () => {
    assert.deepEqual(
      hints.map((hint) => hint.email).sort(),
      ["ada@example.com", "bakery@heidbuechel.example", "info@hotel-mykonos.de"],
    )
  })

  it("keeps the client name when the same address also wrote a letter", () => {
    const hotel = hints.find((hint) => hint.email === "info@hotel-mykonos.de")
    assert.equal(hotel?.name, "Hotel Mykonos")
    assert.equal(hotel?.source, "client")
  })

  it("suggests by a piece of the email or the name", () => {
    assert.deepEqual(
      mailAddressHintsFor(hints, "myk").map((hint) => hint.email),
      ["info@hotel-mykonos.de"],
    )
    assert.deepEqual(
      mailAddressHintsFor(hints, "ADA").map((hint) => hint.email),
      ["ada@example.com"],
    )
    assert.deepEqual(
      mailAddressHintsFor(hints, "heid").map((hint) => hint.email),
      ["bakery@heidbuechel.example"],
    )
  })

  it("shows nothing until something is typed", () => {
    assert.deepEqual(mailAddressHintsFor(hints, ""), [])
    assert.deepEqual(mailAddressHintsFor(hints, "   "), [])
  })

  it("does not invent an address that is not in the lists", () => {
    assert.deepEqual(mailAddressHintsFor(hints, "unknown-person"), [])
  })
})

describe("compose email suggestions", () => {
  it("shows hints on the To field while typing", () => {
    assert.match(form, /mail-to/)
    assert.match(form, /MailAddressField/)
    assert.match(form, /hints/)
    assert.match(form, /mailAddressHintsFor/)
    assert.match(form, /id="mail-cc" name="cc" hints=\{hints\} multiple/)
  })

  it("loads clients, partners and letter senders on the office and Printen compose pages", () => {
    assert.match(office, /loadMailAddressHints/)
    assert.match(printen, /loadMailAddressHints/)
    assert.match(office, /hints=\{hints\}/)
    assert.match(printen, /hints=\{hints\}/)
  })
})
