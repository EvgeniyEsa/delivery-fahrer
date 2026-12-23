import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { mailboxAddress, PRINTEN_MAILBOX } from "./mailbox.ts"
import { letterForTaras, lettersForTaras, printenMailBadgeText, tarasUnreadCount } from "./printen-mail.ts"

const taras = mailboxAddress(PRINTEN_MAILBOX)

describe("printen mail for Taras", () => {
  it("keeps Taras on his broetli address", () => {
    assert.equal(taras, "tarasbulba@broetli.com")
    assert.equal(taras.includes("gulba"), false)
    assert.equal(taras.includes("ru.com"), false)
  })

  it("shows a personal letter addressed to Taras", () => {
    assert.equal(
      letterForTaras({
        from: "Kunde <kunde@example.com>",
        to: `Taras <${taras}>`,
        folder: "inbox",
      }),
      true,
    )
  })

  it("shows a letter Taras sent", () => {
    assert.equal(
      letterForTaras({
        from: `Taras <${taras}>`,
        to: "Kunde <kunde@example.com>",
        folder: "sent",
      }),
      true,
    )
  })

  it("hides eBay and Amazon letters from the Printen window", () => {
    assert.equal(
      letterForTaras({
        from: "eBay <ebay@ebay.com>",
        to: taras,
        folder: "inbox",
      }),
      false,
    )
    assert.equal(
      letterForTaras({
        from: "eBay <ebay@ebay.de>",
        to: taras,
        folder: "inbox",
      }),
      false,
    )
    assert.equal(
      letterForTaras({
        from: '"Amazon.de" <donotreply@amazon.com>',
        to: taras,
        folder: "inbox",
      }),
      false,
    )
  })

  it("hides a letter that is not for Taras", () => {
    assert.equal(
      letterForTaras({
        from: "Kunde <kunde@example.com>",
        to: "info@broetli.com",
        folder: "inbox",
      }),
      false,
    )
  })

  it("counts only unread personal letters for the Printen badge", () => {
    const letters = [
      { from: "Kunde <kunde@example.com>", to: taras, folder: "inbox" as const, unread: true },
      { from: "eBay <ebay@ebay.com>", to: taras, folder: "inbox" as const, unread: true },
      { from: `Taras <${taras}>`, to: "Kunde <kunde@example.com>", folder: "sent" as const, unread: true },
      { from: "Andere <a@example.com>", to: taras, folder: "inbox" as const, unread: false },
    ]
    assert.deepEqual(
      lettersForTaras(letters).map((letter) => letter.from),
      ["Kunde <kunde@example.com>", `Taras <${taras}>`, "Andere <a@example.com>"],
    )
    assert.equal(tarasUnreadCount(letters), 1)
    assert.equal(printenMailBadgeText(1), "1")
    assert.equal(printenMailBadgeText(12), "12")
    assert.equal(printenMailBadgeText(120), "99+")
    assert.equal(printenMailBadgeText(0), "")
    assert.equal(printenMailBadgeText(null), "")
  })

  it("filters the Printen mail page and leaves the admin mailbox complete", () => {
    const printen = readFileSync(new URL("../app/printen/mail/page.tsx", import.meta.url), "utf8")
    const office = readFileSync(new URL("../app/(dashboard)/mail/page.tsx", import.meta.url), "utf8")
    assert.match(printen, /lettersForTaras/)
    assert.match(printen, /tarasUnreadCount/)
    assert.match(printen, /tarasbulba@broetli.com|mailboxAddress\(PRINTEN_MAILBOX\)/)
    assert.equal(office.includes("lettersForTaras"), false)
    assert.equal(office.includes("letterForTaras"), false)
    assert.match(office, /loadConversation\(user/)
  })

  it("shows the unread number on the Printen mail tab when new mail arrives", () => {
    const nav = readFileSync(new URL("../components/printen-portal-nav.tsx", import.meta.url), "utf8")
    const badge = readFileSync(new URL("../components/printen-mail-badge.tsx", import.meta.url), "utf8")
    const actions = readFileSync(new URL("../app/printen/actions.ts", import.meta.url), "utf8")
    const mailActions = readFileSync(new URL("../app/printen/mail-actions.ts", import.meta.url), "utf8")
    assert.match(nav, /PrintenMailBadge/)
    assert.match(nav, /Почта/)
    assert.match(badge, /printenMailUnread/)
    assert.match(badge, /@\/app\/printen\/mail-actions/)
    assert.match(badge, /printenMailBadgeText/)
    assert.equal(badge.includes("@/lib/printen-mail"), false)
    assert.match(badge, /setInterval/)
    assert.match(mailActions, /export async function printenMailUnread/)
    assert.match(mailActions, /tarasUnreadCount/)
    assert.equal(actions.includes("mailbox-read"), false)
    assert.equal(actions.includes("printenMailUnread"), false)
  })
})
