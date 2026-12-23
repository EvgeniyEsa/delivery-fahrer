import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { parseListedLetters } from "./mailbox.ts"
import {
  letterDisplayName,
  letterEmailAddress,
  letterHoverPreview,
  realLetterAddress,
} from "./mail-sender.ts"

const phishing = {
  from: "ELSTER <shipping-morning@meindokuelst.com>",
  returnPath: "<bounce-441@mailer.meindokuelst.com>",
  replyTo: "",
  sender: "",
}

describe("real letter address", () => {
  it("takes the mailbox address and ignores the display name", () => {
    assert.equal(letterEmailAddress("ELSTER <shipping-morning@meindokuelst.com>"), "shipping-morning@meindokuelst.com")
    assert.equal(letterEmailAddress("<bounce-441@mailer.meindokuelst.com>"), "bounce-441@mailer.meindokuelst.com")
    assert.equal(letterEmailAddress("ELSTER"), "")
    assert.equal(letterDisplayName("ELSTER <shipping-morning@meindokuelst.com>"), "ELSTER")
  })

  it("shows Return-Path when it differs from the From address", () => {
    assert.equal(realLetterAddress(phishing), "bounce-441@mailer.meindokuelst.com")
    assert.equal(
      realLetterAddress({
        from: "ELSTER <shipping-morning@meindokuelst.com>",
        returnPath: "<shipping-morning@meindokuelst.com>",
        replyTo: "",
        sender: "",
      }),
      "shipping-morning@meindokuelst.com",
    )
    assert.equal(
      realLetterAddress({
        from: "ELSTER <shipping-morning@meindokuelst.com>",
        returnPath: "",
        replyTo: "Office <office@example.com>",
        sender: "",
      }),
      "shipping-morning@meindokuelst.com",
    )
    assert.equal(realLetterAddress({ from: "ELSTER", returnPath: "", replyTo: "", sender: "" }), "")
  })

  it("keeps Return-Path on a listed letter", () => {
    const raw = [
      "Return-Path: <bounce-441@mailer.meindokuelst.com>",
      "From: ELSTER <shipping-morning@meindokuelst.com>",
      "Reply-To: ELSTER <noreply@meindokuelst.com>",
      "Subject: Neue Nachricht zu Ihrem Dokument",
      "Date: Sat, 19 Dec 2026 17:02:00 +0100",
      "",
      "Hakemuksinne on käsitelty.",
      "",
    ].join("\n")
    const listed = parseListedLetters(
      [`* 1 FETCH (UID 12 FLAGS (\\Recent) BODY[] {${raw.length}}`, raw, ")", "d2 OK Fetch completed"].join("\n"),
    )
    assert.equal(listed[0]?.from, "ELSTER <shipping-morning@meindokuelst.com>")
    assert.equal(listed[0]?.returnPath, "<bounce-441@mailer.meindokuelst.com>")
    assert.equal(listed[0]?.replyTo, "ELSTER <noreply@meindokuelst.com>")
    assert.equal(realLetterAddress(listed[0] ?? { from: "", returnPath: "", replyTo: "", sender: "" }), "bounce-441@mailer.meindokuelst.com")
  })

  it("builds a hover preview without requiring the letter to be opened", () => {
    const preview = letterHoverPreview({
      from: phishing.from,
      returnPath: phishing.returnPath,
      replyTo: "",
      sender: "",
      subject: "Neue Nachricht zu Ihrem Dokument",
      body: "Hakemuksinne on käsitelty. Voit lukea päätöksen kirjautumalla palveluun.",
    })
    assert.match(preview, /bounce-441@mailer\.meindokuelst\.com/)
    assert.match(preview, /Neue Nachricht zu Ihrem Dokument/)
    assert.match(preview, /Hakemuksinne on käsitelty/)
    assert.equal(preview.includes("markSeen"), false)
  })

  it("puts the real address, hover preview, delete and spam on the closed letter", () => {
    const pane = readFileSync(new URL("../components/mail-pane.tsx", import.meta.url), "utf8")
    assert.match(pane, /realLetterAddress/)
    assert.match(pane, /Настоящий адрес/)
    assert.match(pane, /onMouseEnter/)
    assert.match(pane, /letterHoverPreview|hoverPreview/)
    assert.match(pane, /SpamButton/)
    assert.match(pane, /DeleteButton/)
    const openBlock = pane.slice(pane.indexOf("{open ? ("), pane.indexOf("{open && translateError"))
    assert.equal(openBlock.includes("SpamButton"), false)
    assert.equal(openBlock.includes("DeleteButton"), false)
    const hover = pane.slice(pane.indexOf("onMouseEnter"), pane.indexOf("onMouseEnter") + 400)
    assert.equal(hover.includes("markSeen"), false)
    assert.equal(hover.includes("openLetter"), false)
  })

  it("keeps the hover preview from covering the letter text, spam and delete", () => {
    const pane = readFileSync(new URL("../components/mail-pane.tsx", import.meta.url), "utf8")
    const letter = pane.slice(pane.indexOf("<li"), pane.indexOf("</li>"))
    const bodyAt = letter.indexOf("{body}")
    const spamAt = letter.indexOf("<SpamButton")
    const deleteAt = letter.indexOf("<DeleteButton")
    const hoverAt = letter.indexOf('role="tooltip"')
    assert.ok(bodyAt >= 0 && spamAt > bodyAt && deleteAt > bodyAt && hoverAt > spamAt && hoverAt > deleteAt)
    const tooltip = letter.slice(hoverAt, hoverAt + 280)
    assert.equal(tooltip.includes("absolute"), false)
    assert.equal(tooltip.includes("z-20"), false)
  })

  it("opens the letter fully for reading when the hover preview is clicked", () => {
    const pane = readFileSync(new URL("../components/mail-pane.tsx", import.meta.url), "utf8")
    const letter = pane.slice(pane.indexOf("<li"), pane.indexOf("</li>"))
    const hoverAt = letter.indexOf('role="tooltip"')
    assert.ok(hoverAt >= 0)
    const tooltip = letter.slice(hoverAt, letter.indexOf("{open ? (", hoverAt))
    assert.equal(tooltip.includes("pointer-events-none"), false)
    assert.match(tooltip, /openLetter\(row, thread\.key\)/)
    assert.match(tooltip, /cursor-pointer/)
    assert.match(pane, /hoverKey === key && !open/)
    assert.match(pane, /function openLetter\(row: ListedLetter, threadKey\?: string\)/)
    assert.match(pane, /void ensureOpenedBody\(row\)/)
    assert.match(pane, /!long \|\| open/)
    const hoverEnter = pane.slice(pane.indexOf("onMouseEnter"), pane.indexOf("onMouseEnter") + 400)
    assert.equal(hoverEnter.includes("openLetter"), false)
    assert.equal(hoverEnter.includes("markSeen"), false)
  })

  it("still opens a letter whose preview has no body yet", () => {
    const preview = letterHoverPreview({
      from: "Amazon Ads <ads@example.com>",
      returnPath: "<010201a297e129d6-98b762c6-aa3d-475a-a139-598a56d9cbe6-000000@mail.dub.ads.amazon.com>",
      replyTo: "",
      sender: "",
      subject: "Änderungen an der Kosten kontrolle am 1. März 2027",
      body: "",
    })
    assert.match(preview, /В письме нет текста/)
    const pane = readFileSync(new URL("../components/mail-pane.tsx", import.meta.url), "utf8")
    const letter = pane.slice(pane.indexOf("<li"), pane.indexOf("</li>"))
    const tooltip = letter.slice(letter.indexOf('role="tooltip"'))
    assert.match(tooltip, /openLetter\(row, thread\.key\)/)
    assert.match(pane, /Письмо загружается/)
  })
})
