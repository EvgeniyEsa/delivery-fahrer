import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { MAILBOX_USERS, mailboxAddress, type ComposeDraft } from "./mailbox.ts"
import { sendFromMailbox } from "./mailbox-send.ts"

describe("mailbox send", () => {
  it("sends from every mailbox to the address on the form", async () => {
    for (const from of MAILBOX_USERS) {
      const seen: string[] = []
      const draft: ComposeDraft = {
        from,
        to: "person@example.com",
        subject: "Счёт",
        body: "Добрый день",
      }
      const result = await sendFromMailbox(draft, {}, async (to, subject, text, html, fromAddress) => {
        seen.push(`${fromAddress}|${to}|${subject}|${text}|${html ?? ""}`)
        return { ok: true }
      })
      assert.equal(result.ok, true)
      assert.deepEqual(seen, [`${mailboxAddress(from)}|person@example.com|Счёт|Добрый день|`])
    }
  })

  it("returns the send error and does not claim the letter left", async () => {
    const result = await sendFromMailbox(
      { from: "tarasbulba", to: "a@b.c", subject: "Тема", body: "Текст" },
      {},
      async () => ({ ok: false, error: "Письмо не ушло." }),
    )
    assert.equal(result.ok, false)
    if (result.ok) return
    assert.equal(result.error, "Письмо не ушло.")
  })
})
