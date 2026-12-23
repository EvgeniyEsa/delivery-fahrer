import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { auszugReplacementNote, auszugReplacementsForUpload } from "./auszug-replace.ts"
import { auszugMonthsToReplace, keepAuszugFilesOutsideUpload } from "./finance-documents.ts"

describe("Auszug month replacement", () => {
  it("names the replaced December statement and the day it was replaced", () => {
    const note = auszugReplacementNote({
      months: ["2026-12"],
      previousName: "dezember-mitte.csv",
      replacedAt: "2026-12-23T10:18:00.000Z",
    })
    assert.equal(note, "декабрь 2026: прежняя выписка «dezember-mitte.csv» заменена 23.12.2026 более полной")
  })

  it("records a replacement when a fuller December statement drops the partial file", () => {
    const partial = [{ date: "2026-12-02" }, { date: "2026-12-10" }]
    const full = Array.from({ length: 8 }, (_, index) => ({ date: `2026-12-${String(index + 1).padStart(2, "0")}` }))
    const replaced = auszugMonthsToReplace(full, partial)
    assert.equal(replaced.has("2026-12"), true)
    const files = [
      { id: "partial", fileName: "dezember-mitte.csv", column: "lieferung", bank: "commerzbank", months: ["2026-12"] },
      { id: "nov", fileName: "november.csv", column: "lieferung", bank: "commerzbank", months: ["2026-11"] },
    ]
    const kept = keepAuszugFilesOutsideUpload(files, "lieferung", "commerzbank", replaced)
    assert.deepEqual(kept.map((file) => file.id), ["nov"])
    const notes = auszugReplacementsForUpload({
      files,
      kept,
      replaced,
      column: "lieferung",
      bank: "commerzbank",
      replacedAt: "2026-12-23T10:18:00.000Z",
      replacedBy: "dezember-voll.csv",
    })
    assert.equal(notes.length, 1)
    assert.equal(notes[0]?.previousName, "dezember-mitte.csv")
    assert.deepEqual(notes[0]?.months, ["2026-12"])
    assert.match(auszugReplacementNote(notes[0]!), /заменена 23\.12\.2026 более полной/)
  })

  it("does not mark November as replaced when only December is uploaded again", () => {
    const files = [
      { id: "nov", fileName: "november.csv", column: "lieferung", bank: "commerzbank", months: ["2026-11"] },
    ]
    const replaced = auszugMonthsToReplace([{ date: "2026-12-31" }], [{ date: "2026-11-30" }])
    const kept = keepAuszugFilesOutsideUpload(files, "lieferung", "commerzbank", replaced)
    assert.deepEqual(kept.map((file) => file.id), ["nov"])
    assert.deepEqual(
      auszugReplacementsForUpload({
        files,
        kept,
        replaced,
        column: "lieferung",
        bank: "commerzbank",
        replacedAt: "2026-12-23T10:18:00.000Z",
        replacedBy: "dezember.csv",
      }),
      [],
    )
  })

  it("shows the replacement note on the Auszug file and after confirm", () => {
    const inbox = readFileSync(new URL("../components/auszug-inbox.tsx", import.meta.url), "utf8")
    const note = readFileSync(new URL("./auszug-replace.ts", import.meta.url), "utf8")
    const store = readFileSync(new URL("./finance-auszug-store.ts", import.meta.url), "utf8")
    const actions = readFileSync(new URL("../app/(dashboard)/finance/actions.ts", import.meta.url), "utf8")
    const page = readFileSync(new URL("../app/(dashboard)/finance/page.tsx", import.meta.url), "utf8")
    assert.match(inbox, /auszugReplacementNote/)
    assert.match(note, /более полной/)
    assert.match(store, /replaced/)
    assert.match(actions, /replaced/)
    assert.match(page, /listAuszugReplacements/)
  })
})
