"use client"

import { PRINTEN_QUARTER, printenMonthLabel } from "@/lib/printen-period"

export function PrintenPeriodChoice({
  period,
  months,
  onPeriod,
}: {
  period: string
  months: string[]
  onPeriod: (period: string) => void
}) {
  const choices = [
    { id: "all", label: "Все" },
    { id: PRINTEN_QUARTER, label: "Октябрь–декабрь" },
    ...months.map((month) => ({ id: month, label: printenMonthLabel(month) })),
  ]
  return (
    <section className="rounded-xl bg-card px-4 py-3 ring-1 ring-foreground/10">
      <p className="text-sm text-muted-foreground">Период</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {choices.map((choice) => {
          const selected = choice.id === period
          return (
            <button
              key={choice.id}
              type="button"
              aria-pressed={selected}
              onClick={() => onPeriod(choice.id)}
              className={
                selected
                  ? "inline-flex h-9 items-center rounded-lg bg-foreground px-3 text-sm text-background"
                  : "inline-flex h-9 items-center rounded-lg bg-muted px-3 text-sm"
              }
            >
              {choice.label}
            </button>
          )
        })}
      </div>
    </section>
  )
}
