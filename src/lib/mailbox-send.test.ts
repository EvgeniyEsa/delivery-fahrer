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
    let kept = 0
    const result = await sendFromMailbox(
      { from: "tarasbulba", to: "a@b.c", subject: "Тема", body: "Текст" },
      {},
      async () => ({ ok: false, error: "Письмо не ушло." }),
      async () => {
        kept += 1
      },
    )
    assert.equal(result.ok, false)
    if (result.ok) return
    assert.equal(result.error, "Письмо не ушло.")
    assert.equal(kept, 0)
  })

  it("keeps a copy for the sent folder of the mailbox that sent it", async () => {
    const kept: string[] = []
    const result = await sendFromMailbox(
      { from: "info", to: "baker@example.com", subject: "Заказ", body: "Текст" },
      {},
      async () => ({ ok: true }),
      async (draft) => {
        kept.push(`${draft.from}|${draft.to}|${draft.subject}`)
      },
    )
    assert.equal(result.ok, true)
    assert.deepEqual(kept, ["info|baker@example.com|Заказ"])
  })

  it("passes cc and bcc through to the sender", async () => {
    const seen: Array<{ cc?: string[]; bcc?: string[] }> = []
    const result = await sendFromMailbox(
      {
        from: "info",
        to: "person@example.com",
        cc: ["one@example.com", "two@example.com"],
        bcc: ["hidden@example.com"],
        subject: "Тема",
        body: "Текст",
      },
      {},
      async (_to, _subject, _text, _html, _from, copies) => {
        seen.push(copies ?? {})
        return { ok: true }
      },
    )
    assert.equal(result.ok, true)
    assert.deepEqual(seen, [{ cc: ["one@example.com", "two@example.com"], bcc: ["hidden@example.com"] }])
  })

  it("says the letter left even when the sent copy does not finish", async () => {
    const started = Date.now()
    const result = await sendFromMailbox(
      { from: "tarasbulba", to: "info@broetli.com", subject: "test", body: "Текст" },
      {},
      async () => ({ ok: true }),
      () => new Promise(() => undefined),
      40,
    )
    assert.equal(result.ok, true)
    assert.ok(Date.now() - started < 500)
  })
})
