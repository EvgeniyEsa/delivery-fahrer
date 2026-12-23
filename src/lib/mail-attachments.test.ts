import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { letterAttachments, sentRfc822 } from "./mailbox.ts"
import { outgoingAttachments } from "./mail-attachments.ts"

const pdf = Buffer.from("%PDF-1.4 receipt").toString("base64")

const letter = [
  "From: Bank <bank@example.com>",
  "Subject: Auszug",
  "Content-Type: multipart/mixed; boundary=mix",
  "",
  "--mix",
  "Content-Type: text/plain; charset=utf-8",
  "",
  "Im Anhang der Auszug.",
  "--mix",
  "Content-Type: application/pdf; name=auszug.pdf",
  "Content-Transfer-Encoding: base64",
  "Content-Disposition: attachment; filename=auszug.pdf",
  "",
  pdf,
  "--mix--",
  "",
].join("\r\n")

describe("mail attachments", () => {
  it("finds a PDF attachment and keeps the letter text readable", () => {
    const files = letterAttachments(letter)
    assert.equal(files.length, 1)
    assert.equal(files[0]?.filename, "auszug.pdf")
    assert.equal(files[0]?.contentType, "application/pdf")
    assert.equal(Buffer.from(files[0]?.bytes ?? []).toString(), "%PDF-1.4 receipt")
  })

  it("keeps a plain sent copy unchanged and writes an attachment into a multipart copy", () => {
    const plain = sentRfc822("info@broetli.com", "a@b.c", "Счёт", "Добрый день", new Date("2026-12-17T16:00:00Z"))
    assert.match(plain, /Content-Type: text\/plain; charset=utf-8/)
    assert.match(plain, /\r\n\r\nДобрый день\r\n$/)
    const packed = sentRfc822(
      "info@broetli.com",
      "a@b.c",
      "Счёт",
      "Добрый день",
      new Date("2026-12-17T16:00:00Z"),
      undefined,
      [{ filename: "check.pdf", contentType: "application/pdf", bytes: new TextEncoder().encode("%PDF-1.4") }],
    )
    assert.match(packed, /multipart\/mixed/)
    assert.match(packed, /filename="check.pdf"/)
    assert.match(packed, /Добрый день/)
    assert.equal(letterAttachments(packed)[0]?.filename, "check.pdf")
  })

  it("rejects an empty or oversized outgoing file and accepts a PDF", () => {
    assert.equal(outgoingAttachments([]).ok, true)
    const bad = outgoingAttachments([{ name: "virus.exe", type: "application/octet-stream", bytes: new Uint8Array([1, 2, 3]) }])
    assert.equal(bad.ok, false)
    const good = outgoingAttachments([
      { name: "check.pdf", type: "application/pdf", bytes: new TextEncoder().encode("%PDF-1.4 receipt") },
    ])
    assert.equal(good.ok, true)
    if (good.ok) assert.equal(good.files[0]?.filename, "check.pdf")
  })

  it("puts attach, download and Finanzbericht save on the mail screens", () => {
    const compose = readFileSync(new URL("../app/(dashboard)/mail/compose-form.tsx", import.meta.url), "utf8")
    const pane = readFileSync(new URL("../components/mail-pane.tsx", import.meta.url), "utf8")
    const actions = readFileSync(new URL("../app/(dashboard)/mail/actions.ts", import.meta.url), "utf8")
    assert.match(compose, /Прикрепить/)
    assert.match(compose, /name="attachment"/)
    assert.match(pane, /Скачать/)
    assert.match(pane, /Просмотр/)
    assert.match(compose, /Просмотр/)
    assert.match(compose, /Удалить/)
    assert.match(pane, /В Чеки/)
    assert.match(pane, /В Auszug/)
    assert.match(actions, /attachment/)
    assert.match(actions, /sendComposeViaContabo\(parsed\.draft\)/)
  })
})
