"use client"

import { useEffect } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"

import { FINANCE_QUARTERS, financeQuarterCookie, type FinanceQuarter } from "@/lib/finance-quarter"
import { FINANCE_YEARS, financeYearCookie } from "@/lib/finance-report"

export function FinanceYearNav({ year, quarter }: { year: number; quarter: FinanceQuarter }) {
  useEffect(() => {
    document.cookie = financeYearCookie(year)
  }, [year])

  return (
    <nav aria-label="Jahr" className="relative z-20 flex flex-wrap items-center gap-2">
      {FINANCE_YEARS.map((item) => (
        <Link
          key={item}
          href={`/finance?year=${item}&quarter=${quarter}`}
          data-finance-year={item}
          className={item === year ? "rounded-lg bg-foreground px-3 py-2 text-sm text-background" : "rounded-lg px-3 py-2 text-sm ring-1 ring-foreground/15"}
          onClick={() => {
            document.cookie = financeYearCookie(item)
          }}
        >
          {item}
        </Link>
      ))}
    </nav>
  )
}

export function FinanceQuarterNav({ year, quarter }: { year: number; quarter: FinanceQuarter }) {
  const router = useRouter()

  useEffect(() => {
    document.cookie = financeQuarterCookie(quarter)
  }, [quarter])

  function open(next: FinanceQuarter) {
    document.cookie = financeQuarterCookie(next)
    router.push(`/finance?year=${year}&quarter=${next}`)
  }

  return (
    <nav aria-label="Квартал" className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        className={quarter === 0 ? "rounded-lg bg-foreground px-3 py-2 text-sm text-background" : "rounded-lg px-3 py-2 text-sm ring-1 ring-foreground/15"}
        onClick={() => open(0)}
      >
        Год
      </button>
      {FINANCE_QUARTERS.map((item) => (
        <button
          key={item}
          type="button"
          className={item === quarter ? "rounded-lg bg-foreground px-3 py-2 text-sm text-background" : "rounded-lg px-3 py-2 text-sm ring-1 ring-foreground/15"}
          onClick={() => open(item)}
        >
          {item} кв.
        </button>
      ))}
    </nav>
  )
}
