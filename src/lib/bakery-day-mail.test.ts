import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { combineDayOrderLetter, dayMailTargets } from "./bakery-day-mail.ts"
import { BAKERY_SENT_MAILBOX, sendBakeryLetter } from "./bakery-sent.ts"
import { MAILBOX_USERS, mailboxAddress } from "./mailbox.ts"

describe("daytime bakery mail", () => {
  it("builds one letter for every bakery that has an order", () => {
    const letter = combineDayOrderLetter(
      [
        {
          bakery: "Heidbüchel",
          sections: [{ day: "2026-12-20", lines: [{ name: "Brötchen", quantity: 10 }] }],
        },
        {
          bakery: "Kockartz",
          sections: [{ day: "2026-12-20", lines: [{ name: "Croissant", quantity: 4 }] }],
        },
      ],
      "2026-12-19",
      "2026-12-20",
    )
    assert.equal(letter.subject, "Bestellung für morgen 20.12.2026")
    assert.match(letter.text, /Heidbüchel/)
    assert.match(letter.text, /Kockartz/)
    assert.match(letter.text, /Brötchen\t10/)
    assert.match(letter.text, /Croissant\t4/)
    assert.equal(letter.text.split("Guten Tag,").length, 2)
  })

  it("sends that daytime order as one email to the bakeries", () => {
    assert.deepEqual(
      dayMailTargets(["service@baecker-heidbuechel.de", "yvette@kockartz.be", ""]),
      {
        to: "bestellungen@broetli.com",
        bcc: ["service@baecker-heidbuechel.de", "yvette@kockartz.be"],
      },
    )
    assert.deepEqual(dayMailTargets(["", ""]), null)
  })

  it("keeps the daytime copy in the bestellungen sent folder", async () => {
    assert.equal(BAKERY_SENT_MAILBOX, "bestellungen")
    assert.equal(MAILBOX_USERS.includes("bestellungen"), true)
    const kept: string[] = []
    const seen: string[] = []
    const result = await sendBakeryLetter(
      "bestellungen@broetli.com",
      "Bestellung für morgen 20.12.2026",
      "Heidbüchel\nBrötchen\t10",
      "<p>Heidbüchel</p>",
      async (to, subject, text, html, fromAddress, copies) => {
        seen.push(`${fromAddress}|${to}|${subject}|${(copies?.bcc ?? []).join(",")}|${text}|${html ?? ""}`)
        return { ok: true }
      },
      async (draft) => {
        kept.push(`${draft.from}|${draft.to}|${(draft.bcc ?? []).join(",")}|${draft.subject}`)
      },
      { bcc: ["service@example.de", "yvette@example.de"] },
    )
    assert.equal(result.ok, true)
    assert.deepEqual(seen, [
      `${mailboxAddress("bestellungen")}|bestellungen@broetli.com|Bestellung für morgen 20.12.2026|service@example.de,yvette@example.de|Heidbüchel\nBrötchen\t10|<p>Heidbüchel</p>`,
    ])
    assert.deepEqual(kept, [
      "bestellungen|bestellungen@broetli.com|service@example.de,yvette@example.de|Bestellung für morgen 20.12.2026",
    ])
  })

  it("sends the daytime bakery order once from the mail loop", () => {
    const mail = readFileSync(new URL("./bakery-order-mail.ts", import.meta.url), "utf8")
    assert.match(mail, /combineDayOrderLetter/)
    assert.match(mail, /dayMailTargets/)
    assert.equal(mail.includes("await deliverBakeryLetter(email, subject, letter.text, letter.html)"), false)
  })
})
