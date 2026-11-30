import type { Metadata } from "next"
import { Suspense } from "react"

import { PrintenInvoiceImport } from "@/components/printen-invoice-import"
import { PrintenLedgerBoard } from "@/components/printen-ledger-board"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { ledgerStock, ledgerTotals, listLedgerEntries } from "@/lib/printen-ledger"
import { HEIDBUCHEL_PRICES } from "@/lib/printen-prices"

export const metadata: Metadata = {
  title: "Учёт",
}

export default function LedgerPage() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Учёт Printen</h1>
        <p className="text-sm text-muted-foreground">
          Закупки трёх пекарен, упаковка, комиссия и реклама Amazon. Продажу записываете, когда отгрузили: остаток сразу уменьшается.
        </p>
      </div>
      <PrintenInvoiceImport />
      <Suspense fallback={<LedgerFallback />}>
        <LedgerWorkspace />
      </Suspense>
    </div>
  )
}

async function LedgerWorkspace() {
  const entries = (await listLedgerEntries())
    .map((item, index) => ({ item, index }))
    .sort((left, right) => right.item.sort.localeCompare(left.item.sort) || left.index - right.index)
    .map(({ item }) => item)
  const totals = ledgerTotals(entries)
  return (
    <PrintenLedgerBoard
      entries={entries}
      stock={ledgerStock(entries)}
      purchases={totals.purchases}
      expenses={totals.expenses}
      sales={totals.sales}
      spent={totals.spent}
      prices={HEIDBUCHEL_PRICES}
    />
  )
}

function LedgerFallback() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Учёт</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-8 w-full" />
      </CardContent>
    </Card>
  )
}
