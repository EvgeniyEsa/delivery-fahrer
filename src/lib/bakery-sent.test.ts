import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { mailboxAddress } from "./mailbox.ts"
import { BAKERY_SENT_MAILBOX, sendBakeryLetter } from "./bakery-sent.ts"

describe("bakery sent copy", () => {
  it("keeps the order in the info sent folder after it is accepted", async () => {
    const kept: string[] = []
    const seen: string[] = []
    const result = await sendBakeryLetter(
      "service@example.de",
      "Bestellung für morgen 18.12.2026",
      "Heidbüchel\nBrötchen\t10",
      "<p>Heidbüchel</p>",
      async (to, subject, text, html, fromAddress) => {
        seen.push(`${fromAddress}|${to}|${subject}|${text}|${html ?? ""}`)
        return { ok: true }
      },
      async (draft) => {
        kept.push(`${draft.from}|${draft.to}|${draft.subject}|${draft.body}`)
      },
    )
    assert.equal(result.ok, true)
    assert.deepEqual(seen, [
      `${mailboxAddress(BAKERY_SENT_MAILBOX)}|service@example.de|Bestellung für morgen 18.12.2026|Heidbüchel\nBrötchen\t10|<p>Heidbüchel</p>`,
    ])
    assert.deepEqual(kept, [
      "info|service@example.de|Bestellung für morgen 18.12.2026|Heidbüchel\nBrötchen\t10",
    ])
  })

  it("does not keep a copy when the order did not leave", async () => {
    let kept = 0
    const result = await sendBakeryLetter(
      "service@example.de",
      "Bestellung",
      "Text",
      undefined,
      async () => ({ ok: false, error: "Письмо не ушло." }),
      async () => {
        kept += 1
      },
    )
    assert.equal(result.ok, false)
    assert.equal(kept, 0)
  })
})
