import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import {
  addCalendarEvent,
  emptyCalendar,
  giftLeadDates,
  listReminders,
  markReminderDone,
  parseCalendar,
  reminderDue,
  seedLoonaGift,
  shiftDays,
  shiftMonths,
  updateCalendarEventDate,
} from "./office-calendar.ts"

describe("office calendar reminders", () => {
  it("puts a gift reminder a month, two weeks and two days before the birthday, not on the day", () => {
    assert.deepEqual(giftLeadDates("2027-06-02"), [
      { on: "2027-05-02", lead: "month", mark: "за месяц" },
      { on: "2027-05-19", lead: "two-weeks", mark: "за две недели" },
      { on: "2027-05-31", lead: "two-days", mark: "за два дня" },
    ])
    assert.equal(shiftMonths("2027-03-31", -1), "2027-02-28")
    assert.equal(shiftDays("2027-06-02", -2), "2027-05-31")
  })

  it("keeps different reminder kinds with their marks", () => {
    let book = emptyCalendar()
    book = addCalendarEvent(book, {
      id: "gift-1",
      title: "Купить подарок",
      kind: "gift",
      eventDate: "2027-06-02",
      note: "",
      url: "",
    })
    book = addCalendarEvent(book, {
      id: "task-1",
      title: "Позвонить",
      kind: "task",
      eventDate: "2027-01-10",
      note: "",
      url: "",
    })
    const reminders = listReminders(book)
    assert.equal(reminders.filter((item) => item.eventId === "gift-1").length, 3)
    assert.equal(reminders.find((item) => item.eventId === "task-1")?.mark, "дело")
    assert.equal(reminders.find((item) => item.lead === "month")?.mark, "подарок · за месяц")
    assert.equal(reminders.some((item) => item.on === "2027-06-02" && item.eventId === "gift-1"), false)
  })

  it("seeds the Loona gift for the birthday on 2 June 2027", () => {
    const book = seedLoonaGift(emptyCalendar())
    const again = seedLoonaGift(book)
    assert.equal(again.events.length, 1)
    const reminders = listReminders(again)
    assert.deepEqual(
      reminders.map((item) => item.on),
      ["2027-05-02", "2027-05-19", "2027-05-31"],
    )
    assert.match(reminders[0]?.title ?? "", /Loona/)
    assert.match(reminders[0]?.url ?? "", /zigbuy\.de/)
    assert.equal(reminders[0]?.url.includes("fbclid"), false)
  })

  it("marks one lead done without closing the later gift reminders", () => {
    const book = markReminderDone(seedLoonaGift(emptyCalendar()), "gift-loona-2027-06-02:month")
    const open = listReminders(book).filter((item) => !item.done)
    assert.deepEqual(
      open.map((item) => item.lead),
      ["two-weeks", "two-days"],
    )
  })

  it("treats a reminder as due on its day and while it stays open after that day", () => {
    assert.equal(reminderDue("2027-05-02", "2027-05-02", false), true)
    assert.equal(reminderDue("2027-05-02", "2027-05-03", false), true)
    assert.equal(reminderDue("2027-05-02", "2027-05-01", false), false)
    assert.equal(reminderDue("2027-05-02", "2027-05-03", true), false)
  })

  it("drops a broken stored calendar instead of inventing events", () => {
    assert.deepEqual(parseCalendar(null), emptyCalendar())
    assert.deepEqual(parseCalendar({ events: [{ id: "" }] }), emptyCalendar())
    assert.deepEqual(
      parseCalendar({
        events: [{ id: "bad-kind", title: "Без вида", kind: "", eventDate: "2027-01-01", note: "", url: "", done: [] }],
      }),
      emptyCalendar(),
    )
  })

  it("adds the calendar tab next to the board and keeps gift leads in the page", () => {
    const sidebar = readFileSync(new URL("../components/app-sidebar.tsx", import.meta.url), "utf8")
    const page = readFileSync(new URL("../app/(dashboard)/calendar/page.tsx", import.meta.url), "utf8")
    assert.match(sidebar, /href: "\/calendar"/)
    assert.match(sidebar, /Календарь/)
    assert.match(page, /OfficeCalendar/)
    assert.match(page, /за месяц/)
  })

  it("moves a task reminder when the event date is changed", () => {
    let book = addCalendarEvent(emptyCalendar(), {
      id: "task-fragebogen-gartenarbeit",
      title: "Заполнить Fragebogen и отправить письмо по почте",
      kind: "task",
      eventDate: "2027-01-01",
      note: "Gartenarbeit. Дату уточнить.",
      url: "",
    })
    assert.equal(listReminders(book)[0]?.on, "2027-01-01")
    book = updateCalendarEventDate(book, "task-fragebogen-gartenarbeit", "2027-01-15")
    assert.equal(book.events[0]?.eventDate, "2027-01-15")
    assert.equal(listReminders(book)[0]?.on, "2027-01-15")
    assert.equal(listReminders(book)[0]?.title.includes("Fragebogen"), true)
  })

  it("keeps the old date when the new date is broken", () => {
    const book = addCalendarEvent(emptyCalendar(), {
      id: "task-1",
      title: "Позвонить",
      kind: "task",
      eventDate: "2027-01-01",
      note: "",
      url: "",
    })
    assert.deepEqual(updateCalendarEventDate(book, "task-1", "01.01.2027"), book)
    assert.deepEqual(updateCalendarEventDate(book, "missing", "2027-01-15"), book)
  })

  it("moves gift reminders with the birthday and clears the old done marks", () => {
    let book = markReminderDone(seedLoonaGift(emptyCalendar()), "gift-loona-2027-06-02:month")
    book = updateCalendarEventDate(book, "gift-loona-2027-06-02", "2027-06-10")
    const reminders = listReminders(book)
    assert.deepEqual(
      reminders.map((item) => item.on),
      ["2027-05-10", "2027-05-27", "2027-06-08"],
    )
    assert.equal(reminders.every((item) => item.done), false)
  })

  it("lets the calendar change the date of a written reminder", () => {
    const form = readFileSync(new URL("../components/office-calendar.tsx", import.meta.url), "utf8")
    const actions = readFileSync(new URL("../app/(dashboard)/calendar/actions.ts", import.meta.url), "utf8")
    assert.match(form, /updateOfficeReminderDate/)
    assert.match(form, /type="date"/)
    assert.match(actions, /updateCalendarEventDate/)
  })

  it("lets a calendar day be chosen and puts that date into the reminder form", () => {
    const form = readFileSync(new URL("../components/office-calendar.tsx", import.meta.url), "utf8")
    assert.match(form, /<button/)
    assert.match(form, /chooseDay\(cell\.on\)/)
    assert.match(form, /setEventDate\(on\)/)
    assert.match(form, /aria-pressed=\{cell\.on === eventDate\}/)
    assert.match(form, /value=\{eventDate\}/)
    assert.match(form, /Предыдущий месяц/)
    assert.match(form, /Следующий месяц/)
  })
})
