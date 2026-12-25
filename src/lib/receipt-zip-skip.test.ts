import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { matchedReceiptFileIds, receiptZipPendingFiles } from "./receipt-zip-skip.ts"

const stored = [
  { id: "kept", fileName: "Lieferservice Upload-Ordner/01 Januar 2026/schon-da.pdf" },
  { id: "open", fileName: "Lieferservice Upload-Ordner/01 Januar 2026/noch-offen.pdf" },
  { id: "short", fileName: "Lieferservice Upload-Ordner/01 Januar 2026/sehr-langer-name-der-beim-speichern-abgeschnitten-wurde-und-darum-nur-teilweise-im-buch.pdf".slice(0, 120) },
]

describe("receipt ZIP skip", () => {
  it("drops ZIP files that are already uploaded and matched to a booking", () => {
    const matched = matchedReceiptFileIds([
      { receiptId: "kept", status: "matched" },
      { receiptId: "open", status: "open" },
      { receiptId: "short:broetli", status: "matched" },
    ])
    const pending = receiptZipPendingFiles(
      [
        "Lieferservice Upload-Ordner/01 Januar 2026/schon-da.pdf",
        "Lieferservice Upload-Ordner/01 Januar 2026/noch-offen.pdf",
        "Lieferservice Upload-Ordner/01 Januar 2026/neu.pdf",
        "anderer-ordner/schon-da.pdf",
        "Lieferservice Upload-Ordner/01 Januar 2026/sehr-langer-name-der-beim-speichern-abgeschnitten-wurde-und-darum-nur-teilweise-im-buch.pdf",
      ],
      stored,
      matched,
    )
    assert.deepEqual(pending.files, [
      "Lieferservice Upload-Ordner/01 Januar 2026/noch-offen.pdf",
      "Lieferservice Upload-Ordner/01 Januar 2026/neu.pdf",
      "anderer-ordner/schon-da.pdf",
    ])
    assert.equal(pending.skipped, 2)
  })

  it("keeps a same file name when that stored receipt is not matched", () => {
    const pending = receiptZipPendingFiles(
      ["ordner/noch-offen.pdf"],
      stored,
      matchedReceiptFileIds([{ receiptId: "open", status: "amount" }]),
    )
    assert.deepEqual(pending.files, ["ordner/noch-offen.pdf"])
    assert.equal(pending.skipped, 0)
  })

  it("filters the ZIP queue before the confirm list is shown", () => {
    const actions = readFileSync(new URL("../app/(dashboard)/finance/actions.ts", import.meta.url), "utf8")
    const inbox = readFileSync(new URL("../components/receipt-inbox.tsx", import.meta.url), "utf8")
    assert.match(actions, /receiptZipPendingFiles/)
    assert.match(actions, /matchedReceiptFileIds/)
    assert.match(inbox, /уже совпали с проводкой|Пропущено/)
  })
})
