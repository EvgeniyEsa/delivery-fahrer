import type { Metadata } from "next"
import { connection } from "next/server"

import { OfficeCalendar } from "@/components/office-calendar"
import { todayInBerlin } from "@/lib/delivery-date"
import { loadOfficeCalendar } from "@/lib/office-calendar-file"

export const metadata: Metadata = {
  title: "Календарь",
}

export default async function CalendarPage() {
  await connection()
  const today = todayInBerlin()
  const book = await loadOfficeCalendar()
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Календарь</h1>
        <p className="max-w-3xl text-sm text-muted-foreground">
          Напоминания разного вида с пометкой. Подарок ставится за месяц, за две недели и за два дня.
        </p>
      </div>
      <OfficeCalendar book={book} today={today} month={today.slice(0, 7)} />
    </div>
  )
}
