"use server"

import { revalidatePath } from "next/cache"

import { loadOfficeCalendar, saveOfficeCalendar } from "@/lib/office-calendar-file"
import {
  addCalendarEvent,
  markReminderDone,
  REMINDER_KINDS,
  updateCalendarEventDate,
  type ReminderKind,
} from "@/lib/office-calendar"
import { requireOfficeSession } from "@/lib/office-session"

function cleanKind(value: unknown): ReminderKind | null {
  return REMINDER_KINDS.some((item) => item.id === value) ? (value as ReminderKind) : null
}

export async function addOfficeReminder(input: {
  title: string
  kind: string
  eventDate: string
  note: string
  url: string
}) {
  await requireOfficeSession()
  const kind = cleanKind(input.kind)
  const title = input.title.trim().slice(0, 200)
  const eventDate = input.eventDate.trim()
  if (!kind || !title || !/^\d{4}-\d{2}-\d{2}$/.test(eventDate)) return { ok: false as const }
  const book = await loadOfficeCalendar()
  const next = addCalendarEvent(book, {
    id: `cal-${Date.now().toString(36)}`,
    title,
    kind,
    eventDate,
    note: input.note.slice(0, 400),
    url: input.url.slice(0, 500),
  })
  const saved = await saveOfficeCalendar(next)
  revalidatePath("/calendar")
  return { ok: saved, book: next }
}

export async function updateOfficeReminderDate(eventId: string, eventDate: string) {
  await requireOfficeSession()
  const id = eventId.trim()
  const nextDate = eventDate.trim()
  if (!id || !/^\d{4}-\d{2}-\d{2}$/.test(nextDate)) return { ok: false as const }
  const next = updateCalendarEventDate(await loadOfficeCalendar(), id, nextDate)
  const saved = await saveOfficeCalendar(next)
  revalidatePath("/calendar")
  return { ok: saved, book: next }
}

export async function toggleOfficeReminder(reminderId: string, done: boolean) {
  await requireOfficeSession()
  const id = reminderId.trim()
  if (!id) return { ok: false as const }
  const next = markReminderDone(await loadOfficeCalendar(), id, done)
  const saved = await saveOfficeCalendar(next)
  revalidatePath("/calendar")
  return { ok: saved, book: next }
}
