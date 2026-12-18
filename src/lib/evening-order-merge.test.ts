import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { mergeEveningLogs, newerEveningRecord } from "./evening-order-merge.ts"

const clientSave = {
  versions: [
    {
      at: "2026-12-18T10:27:57.000Z",
      lines: [
        { name: "Dinkelbrötchen", article: "H1", quantity: 20 },
        { name: "Oberländer 500g geschnitten", article: "H2", quantity: 1 },
        { name: "Hörnchen", article: "H3", quantity: 2 },
      ],
    },
  ],
}

const olderOffice = {
  versions: [
    {
      at: "2026-12-18T09:00:00.000Z",
      lines: [
        { name: "Dinkelbrötchen", article: "H1", quantity: 20 },
        { name: "Hörnchen", article: "H3", quantity: 2 },
      ],
    },
  ],
}

describe("evening order merge", () => {
  it("keeps the client's later save when the office copy is older", () => {
    const chosen = newerEveningRecord(clientSave, olderOffice)
    assert.equal(chosen?.versions.at(-1)?.lines.some((line) => line.name.startsWith("Oberländer")), true)
  })

  it("keeps a newer office save over an older client copy", () => {
    const office = {
      versions: [{ at: "2026-12-18T11:00:00.000Z", lines: [{ name: "Hörnchen", article: "H3", quantity: 3 }] }],
    }
    assert.equal(newerEveningRecord(clientSave, office)?.versions.at(-1)?.lines[0]?.quantity, 3)
  })

  it("does not drop a day that exists only in the shared store", () => {
    const merged = mergeEveningLogs(
      { "ursula|2026-12-19": clientSave },
      { "other|2026-12-19": olderOffice },
    )
    assert.equal(merged["ursula|2026-12-19"]?.versions[0]?.lines.length, 3)
    assert.equal(merged["other|2026-12-19"]?.versions[0]?.lines.length, 2)
  })

  it("uses the shared store when the machine has no copy of that day", () => {
    const merged = mergeEveningLogs({ "ursula|2026-12-19": clientSave }, {})
    assert.equal(merged["ursula|2026-12-19"]?.versions[0]?.lines.length, 3)
  })
})
