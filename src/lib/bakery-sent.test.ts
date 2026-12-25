import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { MAILBOX_MISSING } from "./mail.ts"
import { mailboxAddress, prepareSubmission } from "./mailbox.ts"
import { BAKERY_SENT_MAILBOX, bakeryMailSubmission, sendBakeryContaboMail, sendBakeryLetter } from "./bakery-sent.ts"

describe("bakery sent copy", () => {
  it("keeps the order in the bestellungen sent folder after it is accepted", async () => {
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
      "bestellungen|service@example.de|Bestellung für morgen 18.12.2026|Heidbüchel\nBrötchen\t10",
    ])
  })

  it("keeps the Kockartz invoice photo on the sent Nachbestellung copy", async () => {
    const photo = new Uint8Array([0xff, 0xd8, 0xff, 0xd9])
    const kept: Array<{ filename?: string; size?: number }> = []
    const seen: string[] = []
    const result = await sendBakeryLetter(
      "yvette@example.de",
      "Nachbestellung für morgen 23.12.2026",
      "Nachbestellung für morgen.",
      "<p>Nachbestellung</p>",
      async (_to, _subject, _text, _html, _from, _copies, attachments) => {
        seen.push((attachments ?? []).map((file) => `${file.filename}:${file.bytes.byteLength}`).join(","))
        return { ok: true }
      },
      async (draft) => {
        kept.push({
          filename: draft.attachments?.[0]?.filename,
          size: draft.attachments?.[0]?.bytes.byteLength,
        })
      },
      undefined,
      [{ filename: "kockartz-lieferschein.jpg", contentType: "image/jpeg", bytes: photo }],
    )
    assert.equal(result.ok, true)
    assert.deepEqual(seen, ["kockartz-lieferschein.jpg:4"])
    assert.deepEqual(kept, [{ filename: "kockartz-lieferschein.jpg", size: 4 }])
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

describe("bakery mail through Contabo", () => {
  it("uses the bestellungen mailbox on the Contabo server, not Cloudflare SMTP", () => {
    const ready = bakeryMailSubmission({
      MAIL_PASSWORD_BESTELLUNGEN: "box-secret",
      SMTP_HOST: "smtp.mx.cloudflare.net",
      SMTP_USER: "api_token",
      SMTP_PASSWORD: "cloudflare-token",
      SMTP_PORT: "465",
    })
    assert.equal(ready.ok, true)
    if (!ready.ok) return
    assert.equal(ready.host, "vmd216914.contaboserver.net")
    assert.equal(ready.port, 587)
    assert.equal(ready.secure, false)
    assert.equal(ready.requireTLS, true)
    assert.equal(ready.user, "bestellungen")
    assert.equal(ready.pass, "box-secret")
    assert.equal(ready.from, "bestellungen@broetli.com")
    assert.equal(JSON.stringify(ready).includes("cloudflare"), false)
    assert.equal(JSON.stringify(ready).includes("api_token"), false)
  })

  it("does not send bakery mail when the bestellungen password is missing", async () => {
    let called = 0
    const result = await sendBakeryContaboMail(
      "service@example.de",
      "Bestellung",
      "Text",
      undefined,
      "bestellungen@broetli.com",
      undefined,
      [],
      { SMTP_HOST: "smtp.mx.cloudflare.net", SMTP_USER: "api_token", SMTP_PASSWORD: "cloudflare-token" },
      () => {
        called += 1
        return { sendMail: async () => undefined }
      },
    )
    assert.equal(result.ok, false)
    if (result.ok) return
    assert.equal(result.error, MAILBOX_MISSING)
    assert.equal(called, 0)
  })

  it("sends the bakery letter through Contabo port 587 with html, copies and the invoice photo", async () => {
    const seen: Array<{ host: string; port: number; user: string; mail: string }> = []
    const photo = new Uint8Array([0xff, 0xd8, 0xff, 0xd9])
    const result = await sendBakeryContaboMail(
      "bestellungen@broetli.com",
      "Test: Versand",
      "Prüfung",
      "<p>Prüfung</p>",
      "bestellungen@broetli.com",
      { bcc: ["service@example.de"] },
      [{ filename: "kockartz-lieferschein.jpg", contentType: "image/jpeg", bytes: photo }],
      {
        MAIL_PASSWORD_BESTELLUNGEN: "box-secret",
        SMTP_HOST: "smtp.mx.cloudflare.net",
        SMTP_USER: "api_token",
        SMTP_PASSWORD: "cloudflare-token",
      },
      (settings) => {
        seen.push({
          host: settings.host,
          port: settings.port,
          user: settings.auth.user,
          mail: "",
        })
        return {
          sendMail: async (mail) => {
            seen[0].mail = `${mail.from}|${mail.to}|${(mail.bcc ?? []).join(",")}|${mail.subject}|${mail.html ?? ""}|${mail.attachments?.[0]?.filename ?? ""}`
          },
        }
      },
    )
    assert.equal(result.ok, true)
    assert.deepEqual(seen, [
      {
        host: "vmd216914.contaboserver.net",
        port: 587,
        user: "bestellungen",
        mail: "bestellungen@broetli.com|bestellungen@broetli.com|service@example.de|Test: Versand|<p>Prüfung</p>|kockartz-lieferschein.jpg",
      },
    ])
  })

  it("hides the mailbox password when Contabo rejects the letter", async () => {
    const result = await sendBakeryContaboMail(
      "service@example.de",
      "Bestellung",
      "Text",
      undefined,
      undefined,
      undefined,
      [],
      { MAIL_PASSWORD_BESTELLUNGEN: "box-secret" },
      () => ({
        sendMail: async () => {
          throw new Error("Invalid login box-secret")
        },
      }),
    )
    assert.equal(result.ok, false)
    if (result.ok) return
    assert.equal(result.error, "Invalid login")
    assert.equal(result.error.includes("box-secret"), false)
  })

  it("keeps site mail on the shared SMTP settings and sends bakery letters through Contabo", () => {
    const bakerySend = readFileSync(new URL("./bakery-sent.ts", import.meta.url), "utf8")
    const siteMail = readFileSync(new URL("./mail.ts", import.meta.url), "utf8")
    const reset = readFileSync(new URL("./password-reset.ts", import.meta.url), "utf8")
    const invoice = readFileSync(new URL("./invoice-mail.ts", import.meta.url), "utf8")
    const letter = readFileSync(new URL("./bakery-day-mail.ts", import.meta.url), "utf8")
    assert.match(bakerySend, /sendBakeryContaboMail/)
    assert.match(bakerySend, /SUBMISSION_HOST/)
    assert.match(bakerySend, /MAIL_PASSWORD_BESTELLUNGEN|mailboxPassword\(BAKERY_SENT_MAILBOX/)
    assert.match(bakerySend, /saveSentCopy/)
    assert.equal(bakerySend.includes("sendTextMail"), false)
    assert.equal(bakerySend.includes("smtp.mx.cloudflare.net"), false)
    assert.match(siteMail, /smtp.mx.cloudflare.net/)
    assert.match(siteMail, /SMTP_HOST/)
    assert.match(reset, /sendTextMail/)
    assert.match(invoice, /sendTextMail/)
    assert.match(letter, /Guten Tag,/)
    assert.match(letter, /anbei unsere Bestellung\./)
    assert.match(letter, /Herzlichen Grüßen,/)
  })

  it("uses the same Contabo submission as a manual letter from bestellungen", () => {
    const env = { MAIL_PASSWORD_BESTELLUNGEN: "box-secret" }
    const manual = prepareSubmission(
      {
        from: "bestellungen",
        to: "bestellungen@broetli.com",
        subject: "Bestellung für morgen 24.12.2026",
        body: "Guten Tag,",
      },
      env,
    )
    const bakery = bakeryMailSubmission(env)
    assert.equal(manual.ok, true)
    assert.equal(bakery.ok, true)
    if (!manual.ok || !bakery.ok) return
    assert.equal(bakery.host, manual.settings.host)
    assert.equal(bakery.port, manual.settings.port)
    assert.equal(bakery.secure, manual.settings.secure)
    assert.equal(bakery.requireTLS, manual.settings.requireTLS)
    assert.equal(bakery.user, manual.settings.authUser)
    assert.equal(bakery.pass, manual.settings.authPass)
    assert.equal(bakery.from, manual.settings.from)
    assert.equal(bakery.from, "bestellungen@broetli.com")
    assert.equal(bakery.port, 587)
  })
})
