import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import {
  groupLettersByDay,
  letterClock,
  letterDayLabel,
  letterNeedsExpand,
  letterPreview,
} from "./mail-chronology.ts"

const morning = Date.parse("2026-12-06T16:11:00.000Z")
const evening = Date.parse("2026-12-06T16:39:00.000Z")
const previous = Date.parse("2026-12-05T16:51:00.000Z")

describe("letter chronology", () => {
  it("names the Berlin day and puts the clock on the side", () => {
    assert.equal(letterDayLabel(morning), "6 декабря")
    assert.equal(letterClock(morning), "17:11")
    assert.equal(letterDayLabel(previous), "5 декабря")
  })

  it("keeps a short letter open and collapses a long one", () => {
    assert.equal(letterNeedsExpand("test"), false)
    assert.equal(letterNeedsExpand("строка\n".repeat(5)), true)
    assert.equal(letterNeedsExpand("а".repeat(221)), true)
    assert.equal(letterPreview("Коротко."), "Коротко.")
    assert.match(letterPreview("Первая строка.\nВторая строка.\nТретья строка и ещё текст."), /…$/)
  })

  it("groups newest letters under the same day", () => {
    const groups = groupLettersByDay([
      { at: evening, date: "", subject: "later" },
      { at: morning, date: "", subject: "earlier" },
      { at: previous, date: "", subject: "yesterday" },
    ])
    assert.deepEqual(
      groups.map((group) => [group.label, group.letters.map((letter) => letter.subject)]),
      [
        ["6 декабря", ["later", "earlier"]],
        ["5 декабря", ["yesterday"]],
      ],
    )
  })

  it("draws the mail list as a timeline that can open and close a long letter", () => {
    const pane = readFileSync(new URL("../components/mail-pane.tsx", import.meta.url), "utf8")
    assert.match(pane, /groupLettersByDay/)
    assert.match(pane, /letterNeedsExpand/)
    assert.match(pane, /Свернуть/)
    assert.match(pane, /Раскрыть/)
  })
})
