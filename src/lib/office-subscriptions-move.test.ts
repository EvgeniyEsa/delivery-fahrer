import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

const root = new URL("../", import.meta.url)

function source(path: string) {
  return readFileSync(new URL(path, root), "utf8")
}

describe("subscriptions moved into B2B and B2C cabinets", () => {
  it("removes Абонементы from the office sidebar", () => {
    const sidebar = source("components/app-sidebar.tsx")
    assert.equal(sidebar.includes("Абонементы"), false)
    assert.equal(sidebar.includes('href: "/subscriptions"'), false)
    assert.match(sidebar, /href: "\/b2b-access"/)
    assert.match(sidebar, /href: "\/b2c-access"/)
    const page = source("app/(dashboard)/subscriptions/page.tsx")
    assert.equal(page.includes("SubscriberBoard"), false)
    assert.match(page, /\/b2b-access/)
    assert.match(page, /\/b2c-access/)
  })

  it("puts B2B client cards, including discount, on the B2B cabinet page", () => {
    const page = source("app/(dashboard)/b2b-access/page.tsx")
    const workspace = source("components/office-client-workspace.tsx")
    const form = source("components/subscriber-form.tsx")
    const board = source("components/subscriber-board.tsx")
    assert.match(page, /OfficeClientWorkspace/)
    assert.match(page, /segment="b2b"/)
    assert.match(workspace, /SubscriberBoard/)
    assert.match(form, /subscriber-discount/)
    assert.match(form, /Скидка на товары/)
    assert.match(board, /скидка/)
    assert.match(workspace, /segment === "b2b"/)
  })

  it("puts B2C client cards, including discount, on the B2C cabinet page", () => {
    const page = source("app/(dashboard)/b2c-access/page.tsx")
    assert.match(page, /OfficeClientWorkspace/)
    assert.match(page, /segment="b2c"/)
  })

  it("creates a new cabinet client in the segment of that page", () => {
    const actions = source("app/(dashboard)/subscriptions/actions.ts")
    const form = source("components/subscriber-form.tsx")
    const store = source("lib/subscribers.ts")
    assert.match(actions, /segment/)
    assert.match(form, /createSubscriber\(input, segment\)/)
    assert.match(store, /segment/)
  })
})
