import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { b2cCabinetIds } from "./b2c-remove-abo.ts"

const cards = [
  { id: "a1", name: "Andrea Düker", address: "Bahnhofstraße 11", segment: "b2c" as const, archivedAt: null },
  { id: "a2", name: "Andrea Düker", address: "Bahnhofstraße 11", segment: "b2c" as const, archivedAt: null },
  { id: "b1", name: "Hotel", address: "Aachen", segment: "b2b" as const, archivedAt: null },
  { id: "c1", name: "Alt", address: "Köln", segment: "b2c" as const, archivedAt: "2026-12-01T00:00:00.000Z" },
  { id: "d1", name: "Andrea Düker", address: "Andere Straße 2", segment: "b2c" as const, archivedAt: null },
]

describe("remove B2C cabinet from abo", () => {
  it("collects every open card of the same person and address", () => {
    assert.deepEqual(b2cCabinetIds(cards, "a1"), ["a1", "a2"])
    assert.deepEqual(b2cCabinetIds(cards, "a2"), ["a1", "a2"])
  })

  it("leaves a different address, a hotel and an already archived card", () => {
    assert.deepEqual(b2cCabinetIds(cards, "d1"), ["d1"])
    assert.deepEqual(b2cCabinetIds(cards, "b1"), [])
    assert.deepEqual(b2cCabinetIds(cards, "c1"), [])
    assert.deepEqual(b2cCabinetIds(cards, "missing"), [])
    assert.deepEqual(b2cCabinetIds(cards, ""), [])
  })

  it("puts Убрать из або on the B2C cabinet card and archives that cabinet", () => {
    const board = readFileSync(new URL("../components/b2b-password-board.tsx", import.meta.url), "utf8")
    const page = readFileSync(new URL("../app/(dashboard)/b2c-access/page.tsx", import.meta.url), "utf8")
    const actions = readFileSync(new URL("../app/(dashboard)/b2c-access/actions.ts", import.meta.url), "utf8")
    const b2b = readFileSync(new URL("../app/(dashboard)/b2b-access/page.tsx", import.meta.url), "utf8")
    assert.match(board, /Убрать из або/)
    assert.match(page, /removeFromAbo=\{removeB2cFromAbo\}/)
    assert.equal(b2b.includes("removeFromAbo"), false)
    assert.match(actions, /export async function removeB2cFromAbo/)
    assert.match(actions, /b2cCabinetIds/)
    assert.match(actions, /setSubscriberArchived/)
    assert.match(actions, /requireOfficeSession/)
    assert.match(actions, /revalidatePath\("\/b2c-access"\)/)
    assert.match(actions, /revalidatePath\("\/subscriptions"\)/)
    assert.match(actions, /revalidatePath\("\/driver"\)/)
  })

  it("asks before removing the cabinet and keeps the password button separate", () => {
    const board = readFileSync(new URL("../components/b2b-password-board.tsx", import.meta.url), "utf8")
    assert.match(board, /Убрать пароль/)
    assert.match(board, /window\.confirm/)
    assert.match(board, /из або/)
    const removeAbo = board.slice(board.indexOf("Убрать из або") - 400, board.indexOf("Убрать из або") + 80)
    assert.match(removeAbo, /confirm/)
  })

  it("puts Убрать из або directly under Убрать пароль on the B2C card", () => {
    const board = readFileSync(new URL("../components/b2b-password-board.tsx", import.meta.url), "utf8")
    const passwordAt = board.indexOf("<RemoveButton")
    const aboAt = board.indexOf("<RemoveFromAboButton")
    assert.ok(passwordAt > 0)
    assert.ok(aboAt > passwordAt)
    assert.match(board.slice(passwordAt, aboAt + 40), /Убрать пароль[\s\S]*RemoveFromAboButton|RemoveButton[\s\S]*RemoveFromAboButton/)
    assert.match(board, /removeFromAbo \? \([\s\S]*<RemoveFromAboButton/)
  })
})
