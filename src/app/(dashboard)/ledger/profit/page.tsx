import type { Metadata } from "next"
import { connection } from "next/server"
import { Suspense } from "react"

import { PrintenProfitView } from "@/components/printen-profit"
import { loadPrintenProfit } from "@/lib/printen-profit"

export const metadata: Metadata = {
  title: "Прибыль Printen",
}

export default function PrintenProfitPage() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Прибыль Printen</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Второе направление фирмы. Чистая прибыль — это доходы, включая сохранённый документ Amazon, минус закупки у пекарен и расходы.
        </p>
      </div>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Считаем…</p>}>
        <ProfitBody />
      </Suspense>
    </div>
  )
}

async function ProfitBody() {
  await connection()
  return <PrintenProfitView profit={await loadPrintenProfit()} />
}
