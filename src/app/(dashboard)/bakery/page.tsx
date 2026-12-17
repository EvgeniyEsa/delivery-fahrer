import type { Metadata } from "next"
import { connection } from "next/server"
import { Suspense } from "react"

import { BakeryPriceList } from "@/components/bakery-price-list"
import { BakeryNoteArchive } from "@/components/bakery-note-archive"
import { PartnerBoard } from "@/components/partner-board"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { bakeryMailRows } from "@/lib/bakery-order-mail"
import { readBakeryPrices } from "@/lib/bakery-prices"
import { outboundMailReady } from "@/lib/mail"
import { listPartners } from "@/lib/partners"

export const metadata: Metadata = {
  title: "Пекарня",
}

export default function BakeryPage() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Пекарня</h1>
        <p className="text-sm text-muted-foreground">
          Партнёры, почта и прайс. Заезд каждый день. Комментарий видит водитель.
        </p>
      </div>
      <Suspense fallback={<BoardFallback />}>
        <PriceWorkspace />
      </Suspense>
      <Suspense fallback={<BoardFallback />}>
        <PartnerWorkspace />
      </Suspense>
      <Suspense fallback={null}>
        <BakeryNoteArchive />
      </Suspense>
    </div>
  )
}

async function PriceWorkspace() {
  await connection()
  const lists = await readBakeryPrices()
  return <BakeryPriceList lists={lists} />
}

async function PartnerWorkspace() {
  await connection()
  const [partners, rows] = await Promise.all([listPartners(), bakeryMailRows(new Date())])
  return <PartnerBoard partners={partners} rows={rows} mailboxReady={outboundMailReady()} />
}

function BoardFallback() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Партнёры</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-8 w-full" />
      </CardContent>
    </Card>
  )
}
