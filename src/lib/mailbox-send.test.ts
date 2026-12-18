import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { MAILBOX_USERS, mailboxAddress, type ComposeDraft, type SubmissionSettings } from "./mailbox.ts"
import { sendComposeViaContabo, sendFromMailbox } from "./mailbox-send.ts"

describe("compose send through Contabo", () => {
  const draft: ComposeDraft = {
    from: "evgenii.esaulko",
    to: "mniessen@caritas.de",
    subject: "Re: Nachfragen Brötchen pause",
    body: "Ja, hallo Michelle.",
  }

  it("uses the mailbox password on the Contabo submission server, not Cloudflare", async () => {
    const seen: SubmissionSettings[] = []
    const result = await sendComposeViaContabo(
      draft,
      { MAIL_PASSWORD_EVGENII_ESAULKO: "box-secret" },
      async (settings) => {
        seen.push(settings)
        return { ok: true }
      },
      async () => undefined,
      10,
    )
    assert.equal(result.ok, true)
    assert.equal(seen.length, 1)
    assert.equal(seen[0].host, "vmd216914.contaboserver.net")
    assert.equal(seen[0].port, 587)
    assert.equal(seen[0].secure, false)
    assert.equal(seen[0].requireTLS, true)
    assert.equal(seen[0].authUser, "evgenii.esaulko")
    assert.equal(seen[0].authPass, "box-secret")
    assert.equal(seen[0].from, "evgenii.esaulko@broetli.com")
    assert.equal(JSON.stringify(seen[0]).includes("cloudflare"), false)
  })

  it("does not send when the mailbox password is missing", async () => {
    let called = 0
    const result = await sendComposeViaContabo(draft, {}, async () => {
      called += 1
      return { ok: true }
    })
    assert.equal(result.ok, false)
    if (result.ok) return
    assert.equal(result.error, "пароль ящика не передан странице")
    assert.equal(called, 0)
  })

  it("returns the server error and does not store a sent copy", async () => {
    let kept = 0
    const result = await sendComposeViaContabo(
      draft,
      { MAIL_PASSWORD_EVGENII_ESAULKO: "box-secret" },
      async () => ({ ok: false, error: "Invalid login" }),
      async () => {
        kept += 1
      },
    )
    assert.equal(result.ok, false)
    if (result.ok) return
    assert.equal(result.error, "Invalid login")
    assert.equal(kept, 0)
  })

  it("still reports the letter as sent when the Sent folder cannot be created", async () => {
    const result = await sendComposeViaContabo(
      draft,
      { MAIL_PASSWORD_EVGENII_ESAULKO: "box-secret" },
      async () => ({ ok: true }),
      async () => {
        throw new Error("Mailbox doesn't exist: Sent")
      },
      20,
    )
    assert.equal(result.ok, true)
  })
})

describe("office compose", () => {
  it("sends through the site mail path instead of the blocked submission port", () => {
    const source = readFileSync(new URL("../app/(dashboard)/mail/actions.ts", import.meta.url), "utf8")
    assert.match(source, /return sendFromMailbox\(parsed\.draft\)/)
    assert.equal(source.includes("sendComposeViaContabo"), false)
  })
})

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
