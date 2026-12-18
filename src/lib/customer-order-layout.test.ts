import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import {
  customerCalendarCell,
  customerOrderMenu,
  customerOrderPrintShell,
  customerOrderShell,
} from "./customer-order-layout.ts"

const root = new URL("../", import.meta.url)

function source(path: string) {
  return readFileSync(new URL(path, root), "utf8")
}

describe("customer order on a phone", () => {
  it("stacks the page in one column and puts the menu beside it only on a wide screen", () => {
    assert.match(customerOrderShell, /flex-col/)
    assert.match(customerOrderShell, /md:flex-row/)
    assert.match(customerOrderShell, /overflow-x-clip/)
    assert.match(customerOrderMenu, /w-full/)
    assert.match(customerOrderMenu, /flex-wrap/)
    assert.match(customerOrderMenu, /md:flex-col/)
    assert.match(customerOrderMenu, /md:w-48/)
  })

  it("keeps slips and invoices printable without the menu", () => {
    assert.match(customerOrderPrintShell, /flex-col/)
    assert.match(customerOrderPrintShell, /print:block/)
    assert.match(customerOrderMenu, /print:hidden/)
  })

  it("keeps each calendar day inside its own column", () => {
    assert.match(customerCalendarCell, /min-w-0/)
    assert.match(customerCalendarCell, /w-full/)
    assert.match(customerCalendarCell, /overflow-hidden/)
    assert.match(customerCalendarCell, /h-11/)
  })

  it("uses the phone layout on B2B and B2C order pages", () => {
    for (const path of [
      "app/order/[token]/page.tsx",
      "app/abo/[token]/page.tsx",
      "components/order-documents-menu.tsx",
      "components/order-calendar.tsx",
      "components/pause-range-calendar.tsx",
      "components/document-range.tsx",
    ]) {
      const text = source(path)
      assert.equal(text.includes("customerOrder") || text.includes("customerCalendarCell"), true, path)
    }
    assert.match(source("app/order/[token]/page.tsx"), /customerOrderShell/)
    assert.match(source("app/abo/[token]/page.tsx"), /customerOrderShell/)
    assert.match(source("app/order/[token]/lieferscheine/page.tsx"), /customerOrderPrintShell/)
    assert.match(source("app/abo/[token]/lieferscheine/page.tsx"), /customerOrderPrintShell/)
    assert.match(source("app/order/[token]/rechnungen/page.tsx"), /customerOrderPrintShell/)
    assert.match(source("app/abo/[token]/rechnungen/page.tsx"), /customerOrderPrintShell/)
  })

  it("stacks bakery buttons until the screen is wide enough for three", () => {
    const form = source("components/b2b-order-form.tsx")
    assert.match(form, /grid-cols-1/)
    assert.match(form, /sm:grid-cols-3/)
    assert.equal(form.includes("grid grid-cols-3 gap-2"), false)
  })

  it("sets the phone width on the B2B and B2C layouts", () => {
    for (const path of ["app/order/layout.tsx", "app/abo/layout.tsx"]) {
      const text = source(path)
      assert.match(text, /width: "device-width"/)
      assert.match(text, /initialScale: 1/)
    }
  })
})
