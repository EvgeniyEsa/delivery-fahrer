import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { gelesenDraft } from "./mail-gelesen.ts"

const pane = readFileSync(new URL("../components/mail-pane.tsx", import.meta.url), "utf8")
const actions = readFileSync(new URL("../app/(dashboard)/mail/actions.ts", import.meta.url), "utf8")

describe("gelesen notice", () => {
  it("writes a short German notice that the letter was read", () => {
    const draft = gelesenDraft({
      from: "info",
      to: "kunde@example.com",
      subject: "Bestellung für Freitag",
    })
    assert.equal(draft.ok, true)
    if (!draft.ok) return
    assert.equal(draft.draft.from, "info")
    assert.equal(draft.draft.to, "kunde@example.com")
    assert.equal(draft.draft.subject, "Gelesen: Bestellung für Freitag")
    assert.match(draft.draft.body, /gelesen/i)
    assert.equal(draft.draft.body.includes("Bestellung für Freitag"), false)
  })

  it("keeps an empty subject as Gelesen", () => {
    const draft = gelesenDraft({ from: "rechnungen", to: "kunde@example.com", subject: "  " })
    assert.equal(draft.ok, true)
    if (!draft.ok) return
    assert.equal(draft.draft.subject, "Gelesen")
  })

  it("does not double the Gelesen prefix", () => {
    const draft = gelesenDraft({ from: "info", to: "kunde@example.com", subject: "Gelesen: Hallo" })
    assert.equal(draft.ok, true)
    if (!draft.ok) return
    assert.equal(draft.draft.subject, "Gelesen: Hallo")
  })

  it("refuses a missing address, a broken address and our own mailbox", () => {
    assert.equal(gelesenDraft({ from: "info", to: "", subject: "Hallo" }).ok, false)
    assert.equal(gelesenDraft({ from: "info", to: "not-an-email", subject: "Hallo" }).ok, false)
    assert.equal(gelesenDraft({ from: "info", to: "info@broetli.com", subject: "Hallo" }).ok, false)
    assert.equal(gelesenDraft({ from: "saulko", to: "kunde@example.com", subject: "Hallo" }).ok, false)
  })
})

describe("gelesen button", () => {
  it("puts Gelesen on an incoming letter and sends the notice", () => {
    assert.match(pane, /GelesenButton/)
    assert.match(pane, /folder === "inbox"/)
    assert.match(actions, /export async function sendGelesen/)
    assert.match(actions, /gelesenDraft/)
    assert.match(actions, /sendComposeViaContabo/)
  })
})
