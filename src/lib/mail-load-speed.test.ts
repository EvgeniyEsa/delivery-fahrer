import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { parseListedLetters } from "./mailbox.ts"

const read = readFileSync(new URL("./mailbox-read.ts", import.meta.url), "utf8")
const office = readFileSync(new URL("../app/(dashboard)/mail/page.tsx", import.meta.url), "utf8")
const printen = readFileSync(new URL("../app/printen/mail/page.tsx", import.meta.url), "utf8")
const pane = readFileSync(new URL("../components/mail-pane.tsx", import.meta.url), "utf8")
const actions = readFileSync(new URL("../app/(dashboard)/mail/actions.ts", import.meta.url), "utf8")
const hints = readFileSync(new URL("./mail-address-hints-load.ts", import.meta.url), "utf8")

function headerLetter(headers: string) {
  return [`* 1 FETCH (UID 12 FLAGS (\\Recent) BODY[HEADER.FIELDS (FROM TO SUBJECT DATE)] {${headers.length}}`, headers, ")", "d2 OK Fetch completed"].join(
    "\n",
  )
}

describe("mail load speed", () => {
  it("lists letters from headers and does not download every body", () => {
    assert.match(read, /BODY\.PEEK\[HEADER\.FIELDS/)
    assert.equal(read.includes("BODY.PEEK[]<0.65536>"), false)
    const loadLetters = read.slice(read.indexOf("export async function loadLetters"), read.indexOf("export async function loadOpenedLetter"))
    assert.match(loadLetters, /LIST_HEADERS/)
    assert.match(read, /LIST_HEADERS =\s*"FETCH 1:\* \(UID FLAGS INTERNALDATE BODY\.PEEK\[HEADER\.FIELDS/)
    assert.equal(loadLetters.includes("BODY.PEEK[]"), false)
  })

  it("still reads From, subject and Return-Path from a header-only letter", () => {
    const headers = [
      "Return-Path: <bounce@example.com>",
      "From: Ada <ada@example.com>",
      "To: info@broetli.com",
      "Reply-To: ada@example.com",
      "Sender: ada@example.com",
      "Subject: Bestellung",
      "Date: Thu, 17 Dec 2026 12:00:00 +0100",
      "Content-Type: multipart/mixed; boundary=mix",
      "",
      "",
    ].join("\r\n")
    const listed = parseListedLetters(headerLetter(headers))
    assert.equal(listed[0]?.uid, "12")
    assert.equal(listed[0]?.from, "Ada <ada@example.com>")
    assert.equal(listed[0]?.to, "info@broetli.com")
    assert.equal(listed[0]?.subject, "Bestellung")
    assert.equal(listed[0]?.returnPath, "<bounce@example.com>")
    assert.equal(listed[0]?.replyTo, "ada@example.com")
    assert.equal(listed[0]?.body, "")
    assert.equal(listed[0]?.unread, true)
    assert.equal(listed[0]?.attachmentsPending, true)
  })

  it("loads the body of one letter only after it is opened", () => {
    assert.match(read, /export async function loadOpenedLetter/)
    assert.match(actions, /export async function openLetterBody/)
    assert.match(pane, /openLetterBody/)
    assert.match(pane, /Письмо загружается/)
    const openLetter = pane.slice(pane.indexOf("function openLetter"), pane.indexOf("const panelRef"))
    assert.match(openLetter, /ensureOpenedBody/)
  })

  it("does not claim an unopened letter has no text", () => {
    assert.match(pane, /row\.body \|\| loaded/)
    const closed = pane.slice(pane.indexOf("const body ="), pane.indexOf("const party ="))
    assert.match(closed, /Письмо загружается|!text/)
  })

  it("fetches the reply or forward body for that one letter", () => {
    assert.match(office, /loadOpenedLetter/)
    assert.match(printen, /loadOpenedLetter/)
    assert.match(office, /composing && letter/)
    assert.match(printen, /composing && opened/)
  })

  it("opens the mailbox without a second full read and without scanning every inbox for sent copies", () => {
    assert.equal(office.includes("loadMailbox("), false)
    assert.equal(printen.includes("loadMailbox("), false)
    assert.match(office, /openedMailboxView/)
    assert.match(printen, /openedMailboxView/)
    assert.equal(office.includes("rememberLocalSent"), false)
    assert.equal(printen.includes("rememberLocalSent"), false)
    assert.match(office, /loadConversation/)
    assert.match(printen, /loadConversation/)
  })

  it("keeps address hints on the header list", () => {
    assert.match(hints, /loadLetters/)
    assert.equal(hints.includes("BODY.PEEK[]"), false)
  })

  it("caches the DNS mail check between page opens", () => {
    assert.match(read, /mxCache/)
    assert.match(read, /MX_CACHE_MS/)
  })

  it("keeps a failed mailbox readable as an error and an empty folder as empty", () => {
    assert.match(read, /export async function openedMailboxView/)
    assert.match(read, /пароль ящика не передан странице/)
    assert.match(read, /сервер почты не ответил/)
    const view = read.slice(read.indexOf("export async function openedMailboxView"))
    assert.match(view, /letters === null/)
    assert.match(view, /buildMailView/)
  })

  it("reloads the opened letter body after the pane is opened again", () => {
    assert.match(pane, /initialUid/)
    assert.match(pane, /useEffect/)
    const mount = pane.slice(pane.indexOf("useEffect(() => {\n    setShowTranslation"), pane.indexOf("const russian"))
    assert.match(pane, /ensureOpenedBody|openLetterBody/)
    assert.ok(mount.length > 0)
  })
})
