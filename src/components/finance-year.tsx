"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"

import { FINANCE_YEARS, financeYearCookie } from "@/lib/finance-report"

export function FinanceYearNav({ year }: { year: number }) {
  const router = useRouter()

  useEffect(() => {
    document.cookie = financeYearCookie(year)
  }, [year])

  function open(next: number) {
    document.cookie = financeYearCookie(next)
    router.push(`/finance?year=${next}`)
  }

  return (
    <nav aria-label="Jahr" className="flex flex-wrap items-center gap-2">
      {FINANCE_YEARS.map((item) => (
        <button
          key={item}
          type="button"
          className={item === year ? "rounded-lg bg-foreground px-3 py-2 text-sm text-background" : "rounded-lg px-3 py-2 text-sm ring-1 ring-foreground/15"}
          onClick={() => open(item)}
        >
          {item}
        </button>
      ))}
    </nav>
  )
}
