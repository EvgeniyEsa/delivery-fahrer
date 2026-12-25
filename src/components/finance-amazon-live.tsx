"use client"

import { useEffect, useState, type ReactNode } from "react"

import { fillFinanceReceiptParses, refreshFinanceAmazonOrders } from "@/app/(dashboard)/finance/actions"
import { FinanceAmazonResult } from "@/components/finance-amazon-result"
import { FinanceBroetliTax } from "@/components/finance-broetli-tax"
import { FinanceCombinedTax } from "@/components/finance-combined-tax"
import { FinanceGartenTax } from "@/components/finance-garten-tax"
import { FinancePrintenTax } from "@/components/finance-printen-tax"
import { useFinanceExpand } from "@/components/finance-columns"
import { broetliTaxMonths, combinedAfterTax, combinedTaxMonths } from "@/lib/combined-tax"
import { scopeFinanceAmazonResult, type FinanceAmazonResult as FinanceAmazonView } from "@/lib/finance-amazon"
import { gartenAfterTax, gartenTaxMonths } from "@/lib/garten-tax"
import { printenTaxMonths, type PrintenTaxLine } from "@/lib/printen-tax"

export function FinanceAmazonLive({
  year,
  quarter = 0,
  periodLabel,
  result,
  error,
  cacheNote,
  balance = null,
  taxLines = [],
}: {
  year: number
  quarter?: 0 | 1 | 2 | 3 | 4
  periodLabel?: string
  result: FinanceAmazonView
  error?: string
  cacheNote?: string
  balance?: ReactNode
  taxLines?: PrintenTaxLine[]
}) {
  const [view, setView] = useState({ result, error: error ?? "", cacheNote: cacheNote ?? "" })
  const expand = useFinanceExpand()
  const scope = expand?.open ?? null
  const shown = scopeFinanceAmazonResult(view.result, scope)

  useEffect(() => {
    let cancelled = false
    refreshFinanceAmazonOrders(year, quarter).then((next) => {
      if (!cancelled && next) setView(next)
    })
    fillFinanceReceiptParses()
    return () => {
      cancelled = true
    }
  }, [year, quarter])

  const gartenRows = scope === "garten" ? gartenTaxMonths({ year, months: shown.months, lines: taxLines }) : []
  const broetliRows = scope === "lieferung" ? broetliTaxMonths({ year, months: shown.months, lines: taxLines }) : []
  const combinedRows = scope == null ? combinedTaxMonths({ year, months: shown.months, monthColumns: shown.monthColumns, lines: taxLines }) : []
  const tax = scope === "printen"
    ? <FinancePrintenTax year={year} periodLabel={periodLabel} rows={printenTaxMonths({ year, months: shown.months, lines: taxLines })} />
    : scope === "garten"
      ? <FinanceGartenTax year={year} periodLabel={periodLabel} rows={gartenRows} />
      : scope === "lieferung"
        ? <FinanceBroetliTax year={year} periodLabel={periodLabel} rows={broetliRows} />
        : scope == null
          ? <FinanceCombinedTax year={year} periodLabel={periodLabel} rows={combinedRows} />
          : null
  const net = scope === "garten" ? gartenAfterTax(gartenRows) : scope == null ? combinedAfterTax(combinedRows) : undefined
  return <FinanceAmazonResult year={year} periodLabel={periodLabel} result={shown} error={scope === "garten" ? "" : view.error} cacheNote={scope === "garten" ? "" : view.cacheNote} scope={scope} balance={scope === "printen" ? balance : null} tax={tax} net={net} />
}
