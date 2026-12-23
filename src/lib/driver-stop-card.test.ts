import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { customerCardIsPartial, customerCardShown } from "./driver-stop-card.ts"

const stack = readFileSync(new URL("../components/driver-stop-stack.tsx", import.meta.url), "utf8")
const list = readFileSync(new URL("../components/driver-list.tsx", import.meta.url), "utf8")
const details = readFileSync(new URL("../components/stable-details.tsx", import.meta.url), "utf8")
const goods = readFileSync(new URL("../components/collected-goods.tsx", import.meta.url), "utf8")
const confirm = readFileSync(new URL("../components/confirm-stop-button.tsx", import.meta.url), "utf8")
const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8")

describe("driver customer card open or closed", () => {
  it("treats the card as only open or closed", () => {
    assert.equal(customerCardShown(true), "open")
    assert.equal(customerCardShown(false), "closed")
    assert.equal(customerCardIsPartial(true, false), false)
    assert.equal(customerCardIsPartial(false, true), false)
    assert.equal(customerCardIsPartial(true, true), true)
  })

  it("lets the open customer card keep its full height", () => {
    assert.match(stack, /driverFitMapHeight/)
    assert.doesNotMatch(stack, /overflow-hidden/)
    assert.doesNotMatch(stack, /max-h-\[/)
    assert.doesNotMatch(stack, /58dvh/)
    assert.doesNotMatch(stack, /max-h-\[58/)
    assert.match(stack, /data-driver-stop-card/)
    assert.doesNotMatch(list, /max-h-\[58/)
    assert.match(css, /details\[data-stop\]\[open\] \{\n  max-height: none;/)
    assert.doesNotMatch(css, /details\[data-stop\][^{]*\{[^}]*max-height:\s*\d/)
  })

  it("closes the card completely and opens it completely", () => {
    assert.match(details, /card.open = true/)
    assert.match(details, /other.open = false/)
    assert.match(goods, /details.open = false/)
    assert.match(confirm, /details.open = false/)
    assert.match(stack, /details.open/)
  })

  it("keeps the same full card after offline reopen, a skipped stop, and a bakery photo", () => {
    assert.match(goods, /openedAt.current === "offline"/)
    assert.match(goods, /revealStop/)
    assert.match(list, /data-pickup/)
    assert.match(list, /BakeryNoteCamera/)
    assert.match(stack, /onRoad/)
  })

  it("uses the same open card for B2B and B2C customers", () => {
    assert.match(list, /DriverCustomerGoods/)
    assert.match(list, /data-stop-id/)
    assert.doesNotMatch(list, /b2b[\s\S]{0,40}max-h|max-h[\s\S]{0,40}b2b/i)
  })

  it("keeps the morning open card at full height so the list and name are not cut off", () => {
    const fold = readFileSync(new URL("../components/driver-stop-goods.tsx", import.meta.url), "utf8")
    const collect = readFileSync(new URL("../components/driver-customer-goods.tsx", import.meta.url), "utf8")
    assert.match(collect, /startOpen=\{collecting\}/)
    assert.match(collect, /hideToggle/)
    assert.doesNotMatch(fold, /max-h-\[42dvh\]/)
    assert.match(fold, /data-stop-goods-list/)
    assert.match(stack, /driverStopMapShown/)
    assert.match(stack, /flex flex-col/)
    assert.doesNotMatch(stack, /gap-2/)
    assert.match(stack, /data-card-open/)
    assert.doesNotMatch(confirm, /scrollIntoView/)
    assert.match(css, /\[data-driver-stop-row\][\s\S]*overflow: visible/)
  })

  it("keeps the confirm button and the next closed stop below the open card", () => {
    const button = confirm.slice(confirm.indexOf("data-confirm="), confirm.indexOf("data-confirm-fill"))
    assert.doesNotMatch(button, /position:\s*fixed|fixed inset|sticky/)
    assert.match(confirm, /data-confirm/)
    assert.match(css, /\[data-driver-stop-row\][\s\S]*overflow: visible/)
    assert.doesNotMatch(stack, /absolute/)
  })
})
