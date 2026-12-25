import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { letterText, readableLetter } from "./mailbox.ts"

describe("Mail letter charset", () => {
  it("reads a windows-1251 quoted-printable letter as normal text", () => {
    const raw = [
      "Content-Type: text/plain; charset=windows-1251",
      "Content-Transfer-Encoding: quoted-printable",
      "",
      "=CF=F0=E8=E2=E5=F2",
    ].join("\n")
    assert.equal(letterText(raw), "Привет")
    assert.equal(letterText(raw).includes("=CF"), false)
  })

  it("reads a utf-8 base64 letter and a letter whose transfer encoding was left out", () => {
    const encoded = Buffer.from("Привет", "utf8").toString("base64")
    assert.equal(
      letterText(`Content-Type: text/plain; charset=utf-8\nContent-Transfer-Encoding: base64\n\n${encoded}`),
      "Привет",
    )
    assert.equal(letterText(`Content-Type: text/plain; charset=utf-8\n\n${encoded}`), "Привет")
  })

  it("repairs utf-8 text that was labeled windows-1252 and shows entity marks as spaces", () => {
    const utf8 = Buffer.from("Grüße", "utf8")
    const mislabeled = [...utf8].map((byte) => String.fromCharCode(byte)).join("")
    assert.equal(
      letterText(`Content-Type: text/plain; charset=windows-1252\n\n${mislabeled}`),
      "Grüße",
    )
    assert.equal(readableLetter("Hallo&zwnj;&zwnj; Welt", false), "Hallo Welt")
    assert.equal(letterText("Content-Type: text/plain; charset=utf-8\n\nHallo&zwnj; Welt"), "Hallo Welt")
  })
})
