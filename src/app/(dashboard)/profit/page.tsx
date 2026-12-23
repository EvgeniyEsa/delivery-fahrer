import type { Metadata } from "next"
import { connection } from "next/server"
import { Suspense } from "react"

import { ProfitQuarterView } from "@/components/profit-quarter-view"
import { ProfitUpload } from "@/components/profit-upload"
import { loadProfitQuarterSafe } from "@/lib/profit-load"

export const metadata: Metadata = {
  title: "Чистая прибыль",
}

export default function ProfitPage() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Чистая прибыль</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Доставка хлеба и абонементы за октябрь, ноябрь и декабрь 2026. Printen и Finanzbericht считаются отдельно.
        </p>
      </div>
      <ProfitUpload />
      <Suspense fallback={<p className="text-sm text-muted-foreground">Считаем квартал…</p>}>
        <ProfitBody />
      </Suspense>
    </div>
  )
}

async function ProfitBody() {
  await connection()
  const loaded = await loadProfitQuarterSafe()
  if ("error" in loaded) return <p className="text-sm text-red-700">{loaded.error}</p>
  return (
    <ProfitQuarterView
      quarter={loaded.quarter}
      mismatches={loaded.mismatches}
      invoices={loaded.invoices}
      bank={loaded.bank}
    />
  )
}
