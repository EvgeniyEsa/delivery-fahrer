import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { bakeryDayOrderLetter, dayMailTargets } from "./bakery-day-mail.ts"
import { BAKERY_SENT_MAILBOX, sendBakeryLetter } from "./bakery-sent.ts"
import { MAILBOX_USERS, mailboxAddress } from "./mailbox.ts"

describe("daytime bakery mail", () => {
  it("gives each bakery its own letter with only its own products", () => {
    const orders = [
      {
        bakery: "Heidbüchel",
        email: "heidbuechel@example.de",
        sections: [{ day: "2026-12-28", lines: [{ name: "Brötchen", quantity: 10 }] }],
      },
      {
        bakery: "Kockartz",
        email: "kockartz@example.de",
        sections: [{ day: "2026-12-28", lines: [{ name: "Croissant", quantity: 4 }] }],
      },
      {
        bakery: "Moss",
        email: "moss@example.de",
        sections: [
          { day: "2027-01-02", lines: [{ name: "Roggenbrot", quantity: 2 }] },
          { day: "2027-01-03", lines: [{ name: "Dinkelbrot", quantity: 3 }] },
        ],
      },
    ]
    for (const order of orders) {
      const letter = bakeryDayOrderLetter(order, "2026-12-27", "2026-12-28")
      assert.ok(letter)
      assert.equal(letter.bakery, order.bakery)
      assert.equal(letter.subject, "Bestellung für morgen 28.12.2026")
      assert.equal(letter.to, "bestellungen@broetli.com")
      assert.deepEqual(letter.bcc, [order.email])
      assert.equal(letter.text.split("Guten Tag,").length, 2)
      for (const section of order.sections) {
        for (const line of section.lines) {
          assert.ok(letter.text.includes(`${line.name}\t${line.quantity}`))
          assert.ok(letter.html.includes(line.name))
        }
      }
      for (const other of orders.filter((row) => row !== order)) {
        for (const body of [letter.text, letter.html]) {
          assert.equal(body.includes(other.bakery), false)
          for (const line of other.sections.flatMap((section) => section.lines)) {
            assert.equal(body.includes(line.name), false)
          }
        }
      }
    }
  })

  it("builds no letter for a bakery without an email", () => {
    assert.equal(bakeryDayOrderLetter({ bakery: "Moss", email: " ", sections: [] }, "2026-12-27", "2026-12-28"), null)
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

  it("sends a separate daytime order per bakery from the mail loop", () => {
    const mail = readFileSync(new URL("./bakery-order-mail.ts", import.meta.url), "utf8")
    assert.match(mail, /for \(const item of ready\)/)
    assert.match(mail, /bakeryDayOrderLetter\(\s*\{ bakery: item\.bakery, sections: item\.filled, email: item\.email \}/)
    assert.match(mail, /results\.set\(item\.bakery, sent\)/)
    assert.match(mail, /results\.get\(item\.bakery\)/)
    assert.doesNotMatch(mail, /combineDayOrderLetter|dayMailTargets/)
    assert.equal(mail.includes("await deliverBakeryLetter(email, subject, letter.text, letter.html)"), false)
  })
})
