import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

describe("ledger page build", () => {
  it("keeps the mail reader out of the Printen actions imported by the ledger board", () => {
    const board = readFileSync(new URL("../components/printen-ledger-board.tsx", import.meta.url), "utf8")
    const actions = readFileSync(new URL("../app/printen/actions.ts", import.meta.url), "utf8")
    const badge = readFileSync(new URL("../components/printen-mail-badge.tsx", import.meta.url), "utf8")
    assert.match(board, /from "@\/app\/printen\/actions"/)
    assert.equal(actions.includes("mailbox-read"), false)
    assert.equal(actions.includes("node:tls"), false)
    assert.match(badge, /from "@\/app\/printen\/mail-actions"/)
    assert.equal(badge.includes("@/lib/printen-mail"), false)
    assert.equal(badge.includes("amazon-forward"), false)
  })
})
