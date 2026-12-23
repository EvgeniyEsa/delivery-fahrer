import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { bakeryMailLinesForLetter } from "./bakery-mail-lines.ts"
import { combineDayOrderLetter } from "./bakery-day-mail.ts"
import {
  kockartzNachbestellungLines,
  kockartzNachbestellungReady,
  kockartzNotePath,
  tourFullyDelivered,
} from "./kockartz-nachbestellung.ts"

const mail = readFileSync(new URL("./bakery-order-mail.ts", import.meta.url), "utf8")
const notes = readFileSync(new URL("./bakery-notes.ts", import.meta.url), "utf8")
const sender = readFileSync(new URL("./mail.ts", import.meta.url), "utf8")
const bakerySend = readFileSync(new URL("./bakery-sent.ts", import.meta.url), "utf8")

const kockartzPickup = [
  { name: "Croissant", article: "K103", quantity: 4 },
  { name: "Winzerbrötchen", article: "K12", quantity: 2, addition: true },
  { name: "Rosinenbrötchen", article: "K20", quantity: 3, addition: true },
]

const openTour = [
  { id: "pick:kockartz", deliveredAt: null },
  { id: "sub:hotel:2026-12-23", deliveredAt: "2026-12-23T06:10:00.000Z" },
  { id: "shop:2", deliveredAt: null },
]

const closedTour = [
  { id: "pick:kockartz", deliveredAt: null },
  { id: "sub:hotel:2026-12-23", deliveredAt: "2026-12-23T06:10:00.000Z" },
  { id: "shop:2", deliveredAt: "2026-12-23T07:40:00.000Z" },
]

describe("Kockartz Nachbestellung waits for the closed tour", () => {
  it("keeps the daytime Kockartz order without evening extras", () => {
    const lines = bakeryMailLinesForLetter("Kockartz", kockartzPickup)
    assert.deepEqual(lines, [{ name: "Croissant", article: "K103", quantity: 4 }])
    const letter = combineDayOrderLetter(
      [{ bakery: "Kockartz", sections: [{ day: "2026-12-24", lines }] }],
      "2026-12-23",
      "2026-12-24",
    )
    assert.match(letter.subject, /Bestellung für morgen/)
    assert.doesNotMatch(letter.text, /Winzerbrötchen/)
    assert.doesNotMatch(letter.subject, /Nachbestellung/)
  })

  it("does not treat the tour as closed while Taras or a B2B stop is still open", () => {
    assert.equal(
      tourFullyDelivered([
        { id: "pick:kockartz", deliveredAt: null },
        { id: "sub:hotel:2026-12-23", deliveredAt: "2026-12-23T06:10:00.000Z" },
        { id: "taras:2026-12-23", deliveredAt: null, canComplete: false, status: "pending" },
      ]),
      false,
    )
    assert.equal(
      tourFullyDelivered([
        { id: "shop:b2c", deliveredAt: "2026-12-23T06:40:00.000Z" },
        { id: "sub:hotel:2026-12-23", deliveredAt: null, canComplete: true, status: "pending" },
      ]),
      false,
    )
  })

  it("does not send Nachbestellung while any customer stop is still open", () => {
    assert.equal(tourFullyDelivered(openTour), false)
    assert.equal(
      kockartzNachbestellungReady({
        tourClosed: tourFullyDelivered(openTour),
        hasPhoto: true,
        lineCount: 2,
        alreadySent: false,
      }),
      false,
    )
  })

  it("does not send Nachbestellung after the tour if the Kockartz invoice photo is missing", () => {
    assert.equal(tourFullyDelivered(closedTour), true)
    assert.equal(
      kockartzNachbestellungReady({
        tourClosed: true,
        hasPhoto: false,
        lineCount: 2,
        alreadySent: false,
      }),
      false,
    )
  })

  it("sends Nachbestellung only after the tour is closed and the invoice photo is ready", () => {
    const lines = kockartzNachbestellungLines(kockartzPickup)
    assert.deepEqual(
      lines.map((line) => `${line.name}:${line.quantity}`),
      ["Winzerbrötchen:2", "Rosinenbrötchen:3"],
    )
    assert.equal(
      kockartzNachbestellungReady({
        tourClosed: tourFullyDelivered(closedTour),
        hasPhoto: true,
        lineCount: lines.length,
        alreadySent: false,
      }),
      true,
    )
    assert.equal(
      kockartzNachbestellungReady({
        tourClosed: true,
        hasPhoto: true,
        lineCount: lines.length,
        alreadySent: true,
      }),
      false,
    )
    assert.equal(
      tourFullyDelivered([
        { id: "pick:kockartz", deliveredAt: null },
        { id: "shop:b2c", deliveredAt: "2026-12-23T06:40:00.000Z", canComplete: true, status: "delivered" },
        { id: "sub:hotel:2026-12-23", deliveredAt: "2026-12-23T07:10:00.000Z" },
        { id: "taras:2026-12-23", deliveredAt: "2026-12-23T07:40:00.000Z", canComplete: false, status: "delivered" },
      ]),
      true,
    )
  })

  it("reads the stored Kockartz invoice photo for the attachment", () => {
    assert.match(notes, /export async function readBakeryNote/)
    assert.match(notes, /kockartz/)
    assert.equal(
      kockartzNotePath("2026-12-23", "/bakery-notes?path=2026-12-23%2Fkockartz%2F171000.jpg"),
      "2026-12-23/kockartz/171000.jpg",
    )
    assert.equal(kockartzNotePath("2026-12-23", "/bakery-notes?path=2026-12-23%2Fmoss%2F1.jpg"), "")
    assert.match(mail, /readBakeryNote/)
    assert.match(mail, /listBakeryNotes/)
    assert.match(sender, /attachments/)
    assert.match(bakerySend, /attachments/)
  })

  it("sends the Nachbestellung letter with the photo only from the mail loop after the tour", () => {
    assert.match(mail, /kockartzNachbestellungReady/)
    assert.match(mail, /tourFullyDelivered/)
    assert.match(mail, /Nachbestellung für morgen/)
    assert.match(mail, /kockartz-lieferschein\.jpg|Lieferschein Kockartz/)
    assert.match(mail, /kind: "nachbestellung"/)
    assert.doesNotMatch(mail, /NACHBESTELLUNG_MAIL = true/)
  })
})
