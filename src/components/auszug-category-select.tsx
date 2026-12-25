"use client"

import { useEffect, useState, useTransition } from "react"
import { useRouter } from "next/navigation"

import { setFinanceAuszugCategory } from "@/app/(dashboard)/finance/actions"
import { AuszugCategoryHelp } from "@/components/auszug-category-help"
import { AUSZUG_CATEGORY_LABELS, auszugCategory, type AuszugCategory } from "@/lib/finance-auszug"

const OPTIONS = ["", "investment", "private", "printen", "broetli", "software", "betriebsausgabe", "storno"] as const

export function AuszugCategorySelect({
  id,
  line,
  help = false,
}: {
  id: string
  line: Parameters<typeof auszugCategory>[0]
  help?: boolean
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const saved = auszugCategory(line)
  const [chosen, setChosen] = useState<AuszugCategory | null>(null)
  const value = chosen ?? saved
  useEffect(() => {
    setChosen(null)
  }, [saved])
  return (
    <div className="flex items-center gap-1">
      <select
        aria-label="Категория строки"
        data-auszug-category={id}
        disabled={pending}
        value={value}
        className="h-8 min-w-32 w-full max-w-full rounded-md border bg-background px-1 text-xs"
        onChange={(event) => {
          const next = event.target.value
          if (!isCategory(next) || next === value) return
          setChosen(next)
          start(async () => {
            const result = await setFinanceAuszugCategory(id, next)
            if (!result.ok) {
              setChosen(null)
              return
            }
            router.refresh()
          })
        }}
      >
        {OPTIONS.map((option) => (
          <option key={option || "empty"} value={option}>
            {AUSZUG_CATEGORY_LABELS[option]}
          </option>
        ))}
      </select>
      {value === "private" ? (
        <span data-auszug-private-check="" className="shrink-0 text-sm font-semibold text-green-700" aria-label="Privat отмечен" title="Privat">
          ✓
        </span>
      ) : null}
      {help ? <AuszugCategoryHelp /> : null}
    </div>
  )
}

function isCategory(value: string): value is AuszugCategory {
  return value === "" || value === "investment" || value === "private" || value === "printen" || value === "broetli" || value === "software" || value === "betriebsausgabe" || value === "storno"
}
