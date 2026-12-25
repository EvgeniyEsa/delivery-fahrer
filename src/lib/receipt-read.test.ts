import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { receiptSellerName } from "./receipt-duplicate.ts"

describe("receipt read preview", () => {
  it("keeps the chosen file and shows a read error instead of dropping the preview", () => {
    const inbox = readFileSync(new URL("../components/receipt-inbox.tsx", import.meta.url), "utf8")
    const actions = readFileSync(new URL("../app/(dashboard)/finance/actions.ts", import.meta.url), "utf8")
    assert.match(inbox, /event\.preventDefault\(\)/)
    assert.match(inbox, /data\.set\("receipt", file\)/)
    assert.match(inbox, /file\.name/)
    assert.match(inbox, /read && !read\.ok/)
    assert.match(inbox, /Array\.isArray\(read\.entries\)/)
    assert.match(actions, /Чек не прочитан/)
    assert.match(actions, /catch \{/)
  })

  it("keeps a recognized zero amount and still rejects an empty amount", () => {
    const inbox = readFileSync(new URL("../components/receipt-inbox.tsx", import.meta.url), "utf8")
    const actions = readFileSync(new URL("../app/(dashboard)/finance/actions.ts", import.meta.url), "utf8")
    assert.match(inbox, /read\.amount == null \? "" : String\(read\.amount\)/)
    assert.match(actions, /amountText/)
    assert.match(actions, /Math\.abs\(gross\) > 100000/)
    assert.equal(actions.includes("gross < 0"), false)
    assert.equal(actions.includes("gross <= 0"), false)
  })

  it("does not crash the duplicate check when the seller is missing", () => {
    assert.equal(receiptSellerName(undefined as unknown as string), "Без названия")
  })

  it("passes statement matches to the Printen and Garten receipt cards", () => {
    const page = readFileSync(new URL("../app/(dashboard)/finance/page.tsx", import.meta.url), "utf8")
    assert.match(page, /scope="printen"/)
    assert.match(page, /scope="garten"/)
    assert.equal(page.includes('rows={receipts} scope="printen"'), false)
    assert.equal(page.includes('rows={receipts} scope="garten"'), false)
    assert.match(page, /auszug=\{auszug\.receipts\} scope="printen"/)
    assert.match(page, /auszug=\{auszug\.receipts\} scope="garten"/)
  })
})
