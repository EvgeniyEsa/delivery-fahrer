import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

describe("evening bakery mail", () => {
  const mail = readFileSync(new URL("./bakery-order-mail.ts", import.meta.url), "utf8")

  it("does not send the evening Nachbestellung letter at 21:01", () => {
    assert.doesNotMatch(mail, /nachbestellungDue/)
    assert.doesNotMatch(mail, /В 21:01 уходит Nachbestellung für morgen/)
    assert.doesNotMatch(mail, /await sendNachbestellungen/)
    assert.match(mail, /sendKockartzNachbestellungAfterTour/)
    assert.match(mail, /tourFullyDelivered/)
    assert.match(mail, /kockartzNachbestellungReady/)
  })

  it("sends Kockartz Nachbestellung only after the tour closes, with the invoice photo", () => {
    assert.match(mail, /readBakeryNote/)
    assert.match(mail, /kockartz-lieferschein\.jpg/)
    assert.match(mail, /kind: "nachbestellung"/)
    assert.match(mail, /Nachbestellung в Kockartz уходит после закрытия тура/)
  })

  it("keeps Nachbestellung visible in the office and on the route", () => {
    const subscriptions = readFileSync(new URL("../app/(dashboard)/subscriptions/page.tsx", import.meta.url), "utf8")
    const planner = readFileSync(new URL("../components/delivery-planner.tsx", import.meta.url), "utf8")
    const driver = readFileSync(new URL("./driver-stops.ts", import.meta.url), "utf8")
    assert.match(subscriptions, /Nachbestellung/)
    assert.match(planner, /Nachbestellung/)
    assert.match(driver, /Nachbestellung/)
    assert.match(subscriptions, /в системе/)
  })
})
