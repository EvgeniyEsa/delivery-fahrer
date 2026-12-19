import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import {
  correspondentAddress,
  groupConversation,
  groupLettersByCorrespondent,
  groupLettersByDay,
  threadsForFolder,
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

  it("keeps each correspondent in a separate thread and the time order inside it", () => {
    const yvette = "Yvette Hensgens <yvette@kockartz.be>"
    const same = "yvette@kockartz.be"
    const hava = "Hava Yazici <havvamu@googlemail.com>"
    const threads = groupLettersByCorrespondent(
      [
        { at: evening, date: "", from: hava, to: "info@broetli.com", subject: "Bestellung", uid: "1" },
        { at: morning, date: "", from: yvette, to: "info@broetli.com", subject: "Morgen", uid: "2" },
        { at: previous, date: "", from: same, to: "info@broetli.com", subject: "Rechnung", uid: "3" },
      ],
      "from",
    )
    assert.equal(correspondentAddress(yvette), "yvette@kockartz.be")
    assert.equal(correspondentAddress(same), "yvette@kockartz.be")
    assert.deepEqual(
      threads.map((thread) => [thread.key, thread.letters.map((letter) => letter.subject)]),
      [
        ["havvamu@googlemail.com", ["Bestellung"]],
        ["yvette@kockartz.be", ["Morgen", "Rechnung"]],
      ],
    )
    const sent = groupLettersByCorrespondent(
      [
        { at: evening, date: "", from: "info@broetli.com", to: hava, subject: "A", uid: "4" },
        { at: morning, date: "", from: "info@broetli.com", to: yvette, subject: "B", uid: "5" },
      ],
      "to",
    )
    assert.deepEqual(
      sent.map((thread) => thread.key),
      ["havvamu@googlemail.com", "yvette@kockartz.be"],
    )
  })

  it("keeps the reply in the same chain as the letter it answers", () => {
    const hava = "Hava Yazici-Murtezaoglu <havvamu@googlemail.com>"
    const threads = groupConversation([
      {
        at: evening,
        date: "",
        from: hava,
        to: "info@broetli.com",
        subject: "Bestellung #6278",
        uid: "10",
        folder: "inbox" as const,
      },
      {
        at: evening + 60_000,
        date: "",
        from: "info@broetli.com",
        to: "havvamu@googlemail.com",
        subject: "Re: Bestellung #6278",
        uid: "10",
        folder: "sent" as const,
      },
      {
        at: morning,
        date: "",
        from: "Yvette Hensgens <yvette@kockartz.be>",
        to: "info@broetli.com",
        subject: "Morgen",
        uid: "11",
        folder: "inbox" as const,
      },
    ])
    assert.deepEqual(
      threads.map((thread) => [thread.key, thread.letters.map((letter) => letter.subject)]),
      [
        ["havvamu@googlemail.com", ["Re: Bestellung #6278", "Bestellung #6278"]],
        ["yvette@kockartz.be", ["Morgen"]],
      ],
    )
    assert.deepEqual(
      threadsForFolder(threads, "inbox").map((thread) => thread.key),
      ["havvamu@googlemail.com", "yvette@kockartz.be"],
    )
    assert.deepEqual(
      threadsForFolder(threads, "sent").map((thread) => thread.key),
      ["havvamu@googlemail.com"],
    )
  })

  it("draws each correspondent as a thread that can open and close a long letter", () => {
    const pane = readFileSync(new URL("../components/mail-pane.tsx", import.meta.url), "utf8")
    assert.match(pane, /groupConversation/)
    assert.match(pane, /threadsForFolder/)
    assert.match(pane, /groupLettersByDay/)
    assert.match(pane, /Ответ/)
    assert.match(pane, /letterNeedsExpand/)
    assert.match(pane, /Свернуть/)
    assert.match(pane, /Раскрыть/)
    assert.match(pane, /select-text/)
    assert.equal(pane.includes("<button"), true)
    assert.equal(/<button[\s\S]*row\.subject/.test(pane), false)
  })

  it("paints neighboring correspondent threads with different accents", () => {
    const pane = readFileSync(new URL("../components/mail-pane.tsx", import.meta.url), "utf8")
    assert.match(pane, /threadAccent/)
    assert.match(pane, /threads\.map\(\(thread, index\)/)
    assert.match(pane, /threadAccent\(index\)/)
    const accents = pane.match(/THREAD_ACCENTS = \[([\s\S]*?)\]/)
    assert.ok(accents)
    const colors = [...accents[1].matchAll(/border-l-[a-z]+-\d+/g)].map((match) => match[0])
    assert.ok(colors.length >= 4)
    assert.equal(new Set(colors).size, colors.length)
    assert.equal(colors[0] === colors[1], false)
  })

  it("loads sent replies together with the inbox chain", () => {
    const office = readFileSync(new URL("../app/(dashboard)/mail/page.tsx", import.meta.url), "utf8")
    const printen = readFileSync(new URL("../app/printen/mail/page.tsx", import.meta.url), "utf8")
    const pane = readFileSync(new URL("../components/mail-pane.tsx", import.meta.url), "utf8")
    assert.match(office, /loadConversation/)
    assert.match(printen, /loadConversation/)
    assert.match(pane, /letterKey/)
    assert.match(pane, /letterFolder\(row\)/)
  })
})
