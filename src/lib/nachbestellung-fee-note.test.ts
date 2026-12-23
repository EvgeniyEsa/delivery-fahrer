import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { NACHBESTELLUNG_FEE_NOTE, NACHBESTELLUNG_GEBUEHR } from "./nachbestellung-fee.ts"

const root = new URL("../", import.meta.url)

function source(path: string) {
  return readFileSync(new URL(path, root), "utf8")
}

describe("Nachbestellung fee note on the order portals", () => {
  it("keeps the fee at 1.50 and shows the exact portal note", () => {
    assert.equal(NACHBESTELLUNG_GEBUEHR, 1.5)
    assert.equal(
      NACHBESTELLUNG_FEE_NOTE,
      "Wenn Sie die Ware trotzdem morgen erhalten möchten, obwohl Sie nach Feierabend bestellt haben, ist das möglich — es wird jedoch eine Gebühr als Nachbestellung berechnet. Oder Sie können die Ware für übermorgen bestellen, dann fällt keine Gebühr an.",
    )
  })

  it("does not keep the old explanation about the Kockartz office, the delivery note, or doing the work twice", () => {
    assert.doesNotMatch(NACHBESTELLUNG_FEE_NOTE, /Kockartz/)
    assert.doesNotMatch(NACHBESTELLUNG_FEE_NOTE, /Lieferschein/)
    assert.doesNotMatch(NACHBESTELLUNG_FEE_NOTE, /zweimal/)
    assert.doesNotMatch(NACHBESTELLUNG_FEE_NOTE, /einem Durchgang/)
  })

  it("shows the note on the B2B order page components and on the B2C abo page", () => {
    assert.match(source("components/order-prices.tsx"), /NACHBESTELLUNG_FEE_NOTE/)
    assert.match(source("components/b2b-order-form.tsx"), /OrderPrices/)
    assert.match(source("components/b2b-address-orders.tsx"), /OrderPrices/)
    assert.match(source("app/order/[token]/page.tsx"), /B2bOrderForm/)
    assert.match(source("app/abo/[token]/page.tsx"), /NACHBESTELLUNG_FEE_NOTE/)
    assert.match(source("app/abo/[token]/page.tsx"), /B2bOrderForm/)
  })
})
