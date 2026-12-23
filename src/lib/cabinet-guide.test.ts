import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { guideFromStore, withCabinetGuide } from "./cabinet-guide.ts"

describe("cabinet how-to text", () => {
  it("keeps a saved guide on that client and leaves the other client on the default", () => {
    const store = withCabinetGuide({}, ["mischa"], "Nur für Mischa.")
    assert.equal(guideFromStore(store, ["mischa"], "Standard"), "Nur für Mischa.")
    assert.equal(guideFromStore(store, ["andrea"], "Standard"), "Standard")
  })

  it("writes the same cabinet guide to every card of that person and does not touch another id", () => {
    const first = withCabinetGuide({ andrea: "Andrea Text" }, ["mischa-1", "mischa-2"], "Mischa Text")
    assert.equal(first["mischa-1"], "Mischa Text")
    assert.equal(first["mischa-2"], "Mischa Text")
    assert.equal(first.andrea, "Andrea Text")
  })

  it("falls back to the default when the saved guide is empty or missing", () => {
    assert.equal(guideFromStore({}, ["mischa"], "Standard"), "Standard")
    assert.equal(guideFromStore({ mischa: "   " }, ["mischa"], "Standard"), "Standard")
    assert.equal(guideFromStore({ mischa: "Eigen" }, [], "Standard"), "Standard")
  })

  it("saves the how-to field with the card and resets the card when another client is shown", () => {
    const board = readFileSync(new URL("../components/b2b-password-board.tsx", import.meta.url), "utf8")
    const b2c = readFileSync(new URL("../app/(dashboard)/b2c-access/actions.ts", import.meta.url), "utf8")
    const b2b = readFileSync(new URL("../app/(dashboard)/b2b-access/actions.ts", import.meta.url), "utf8")
    const b2cPage = readFileSync(new URL("../app/(dashboard)/b2c-access/page.tsx", import.meta.url), "utf8")
    const b2bPage = readFileSync(new URL("../app/(dashboard)/b2b-access/page.tsx", import.meta.url), "utf8")
    assert.match(board, /name="guide"/)
    assert.match(board, /key=\{`guide-\$\{client\.id\}`\}/)
    assert.match(board, /setGuide\(client\.guide \?\? ""\)/)
    assert.match(board, /\[client\.id\]/)
    assert.match(b2c, /formData\.get\("guide"\)/)
    assert.match(b2c, /writeCabinetGuide/)
    assert.match(b2b, /formData\.get\("guide"\)/)
    assert.match(b2b, /writeCabinetGuide/)
    assert.match(b2cPage, /guideFromStore/)
    assert.match(b2bPage, /guideFromStore/)
  })
})
