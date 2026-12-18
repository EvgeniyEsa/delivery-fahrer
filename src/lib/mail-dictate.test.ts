import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { dictateHint, dictateInto } from "./mail-dictate.ts"

describe("voice dictation into the letter", () => {
  it("writes the spoken words into an empty letter", () => {
    const next = dictateInto("", "Hallo zusammen", 0)
    assert.equal(next.text, "Hallo zusammen")
    assert.equal(next.cursor, next.text.length)
  })

  it("continues the sentence the person already typed", () => {
    const next = dictateInto("Hallo zusammen,", "könnten Sie mir", 15)
    assert.equal(next.text, "Hallo zusammen, könnten Sie mir")
    assert.equal(next.cursor, next.text.length)
  })

  it("inserts the phrase at the cursor and keeps the rest of the letter", () => {
    const next = dictateInto("Hallo.\n\nDanke.", "bitte", 6)
    assert.equal(next.text, "Hallo. bitte\n\nDanke.")
    assert.equal(next.cursor, 12)
  })

  it("ignores silence and does not add a second space", () => {
    assert.deepEqual(dictateInto("Hallo ", "   ", 6), { text: "Hallo ", cursor: 6 })
    assert.equal(dictateInto("Hallo ", "zusammen", 6).text, "Hallo zusammen")
  })

  it("explains a blocked microphone and stays quiet when the person stops", () => {
    assert.equal(dictateHint("not-allowed"), "Разрешите микрофон.")
    assert.equal(dictateHint("no-speech"), "Речь не слышно. Говорите ближе к телефону.")
    assert.equal(dictateHint("audio-capture"), "Микрофон не найден.")
    assert.equal(dictateHint("aborted"), "")
    assert.equal(dictateHint("network"), "Диктовка остановилась.")
  })
})
