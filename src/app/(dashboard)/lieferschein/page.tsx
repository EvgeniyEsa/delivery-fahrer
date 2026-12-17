import type { Metadata } from "next"
import { connection } from "next/server"
import { Suspense } from "react"

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { officeLieferscheine, type OfficeLieferschein } from "@/lib/b2b-order-notice"

export const metadata: Metadata = {
  title: "Lieferschein",
}

export default function LieferscheinPage() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Lieferschein</h1>
        <p className="text-sm text-muted-foreground">
          Накладные отелей на сегодня и дальше. Первый заказ остаётся сверху. Добавку до 18:00 можно
          скопировать в пекарню, с 18:00 она помечена для водителя.
        </p>
      </div>
      <Suspense fallback={<LieferscheinFallback />}>
        <LieferscheinList />
      </Suspense>
    </div>
  )
}

async function LieferscheinList() {
  await connection()
  const slips = await officeLieferscheine()
  if (slips.length === 0) {
    return <p className="text-sm text-muted-foreground">На сегодня и дальше накладных нет.</p>
  }
  return (
    <div className="flex flex-col gap-4">
      {slips.map((slip) => (
        <SlipCard key={slip.id} slip={slip} />
      ))}
    </div>
  )
}

function SlipCard({ slip }: { slip: OfficeLieferschein }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">
          {slip.customerName}
          {slip.slip ? ` · ${slip.slip}` : ""}
        </CardTitle>
        <p className="text-sm text-muted-foreground">
          {slip.dayLabel}
          {slip.clock ? ` · ${slip.clock}` : ""}
          {slip.address ? ` · ${slip.address}` : ""}
        </p>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 text-sm">
        <Lines title={slip.bakery.length > 0 || slip.driver.length > 0 ? "Основной заказ" : "Заказ"} lines={slip.main} />
        {slip.bakery.length > 0 ? <Lines title="В пекарню" lines={slip.bakery} /> : null}
        {slip.driver.length > 0 ? <Lines title="Водителю" lines={slip.driver} /> : null}
      </CardContent>
    </Card>
  )
}

function Lines({ title, lines }: { title: string; lines: Array<{ name: string; quantity: number }> }) {
  return (
    <div>
      <p className="font-medium">{title}</p>
      {lines.length === 0 ? (
        <p className="text-muted-foreground">Пусто.</p>
      ) : (
        <ul>
          {lines.map((line) => (
            <li key={`${title}-${line.name}`}>
              {line.name} × {line.quantity}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function LieferscheinFallback() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Lieferschein</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-8 w-full" />
      </CardContent>
    </Card>
  )
}
