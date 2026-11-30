import type { Metadata } from "next"
import { Suspense } from "react"

import { PrintenLedgerBoard } from "@/components/printen-ledger-board"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { listLedgerEntries } from "@/lib/printen-ledger"

export const metadata: Metadata = {
  title: "Учёт",
}

export default function LedgerPage() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Учёт Printen</h1>
        <p className="text-sm text-muted-foreground">Здесь указываются продажи.</p>
      </div>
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
  return <PrintenLedgerBoard entries={entries} />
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
