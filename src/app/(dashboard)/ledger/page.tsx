import type { Metadata } from "next"
import Link from "next/link"
import { Suspense } from "react"

import { loadAmazonSpOrders } from "@/app/(dashboard)/amazon/orders/actions"
import { amazonOrdersTotal } from "@/lib/amazon-sp-order-view"
import { PrintenInvoiceImport } from "@/components/printen-invoice-import"
import { PrintenLedgerBoard } from "@/components/printen-ledger-board"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { orderPrintenRows, readPrintenItemOrder } from "@/lib/printen-day-orders"
import { omitHiddenPrinten, readHiddenPrinten } from "@/lib/printen-hidden"
import { applyPrintenNames, readPrintenNames } from "@/lib/printen-names"
import { listAuszugReceiptLinks } from "@/lib/auszug-receipt-link-store"
import { listAuszugLines } from "@/lib/finance-auszug-store"
import { printenAccountEntries, printenAccountProfit, printenAccountVatRows, printenFinanceTotals, printenVatYear } from "@/lib/printen-finance"
import { ledgerStock, listLedgerEntries } from "@/lib/printen-ledger"
import { amazonSaleLines } from "@/lib/printen-profit"
import { expandBakeryReceipts } from "@/lib/receipt-split-store"
import { listReceipts } from "@/lib/receipt-store"
import { printenPickup } from "@/lib/printen-pickup"
import { listPrintenPhotoStamps } from "@/lib/printen-photos"
import { HEIDBUCHEL_PRICES } from "@/lib/printen-prices"

export const metadata: Metadata = {
  title: "Учёт Printen",
}

export default function LedgerPage() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">Учёт Printen</h1>
          <p className="text-sm text-muted-foreground">
            Закупки приходят из накладной. Продажи будут приходить из Amazon.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            className="h-11"
            render={<Link href="/printen" target="_blank" rel="noreferrer" />}
          >
            Заказы сотрудника
          </Button>
          <Button
            variant="outline"
            className="h-11"
            render={<Link href="/printen/mail" target="_blank" rel="noreferrer" />}
          >
            Почта Тараса
          </Button>
        </div>
      </div>
      <PrintenInvoiceImport />
      <Suspense fallback={<LedgerFallback />}>
        <LedgerWorkspace />
      </Suspense>
    </div>
  )
}

async function LedgerWorkspace() {
  const ledger = await listLedgerEntries()
  const receipts = await expandBakeryReceipts(await listReceipts())
  const auszugLines = await listAuszugLines()
  const entries = printenAccountEntries(auszugLines, receipts, ledger, await listAuszugReceiptLinks())
    .map((item, index) => ({ item, index }))
    .sort((left, right) => right.item.sort.localeCompare(left.item.sort) || left.index - right.index)
    .map(({ item }) => item)
  const totals = printenFinanceTotals(entries)
  const amazonOrders = await loadAmazonSpOrders()
  const amazonSales = amazonOrders.ok ? amazonOrdersTotal(amazonOrders.orders) : 0
  const itemOrder = await readPrintenItemOrder()
  const names = await readPrintenNames()
  const stock = orderPrintenRows(
    omitHiddenPrinten(applyPrintenNames(ledgerStock(ledger), names), await readHiddenPrinten()),
    itemOrder,
  )
  return (
    <PrintenLedgerBoard
      categoryEdit
      categoryLines={Object.fromEntries(auszugLines.map((line) => [line.id, { private: line.private, investment: line.investment, printenExpense: line.printenExpense, broetliExpense: line.broetliExpense, softwareExpense: line.softwareExpense, betriebsausgabeExpense: line.betriebsausgabeExpense, storno: line.storno }]))}
      entries={entries}
      stock={stock}
      purchases={totals.purchases}
      expenses={totals.expenses}
      sales={amazonSales}
      amazonOrders={amazonOrders.ok ? amazonOrders.orders : []}
      receiptVatRows={printenAccountVatRows(receipts, ledger)}
      vatYear={printenVatYear()}
      netProfit={printenAccountProfit(amazonSales, totals.spent)}
      saleRows={amazonSaleLines()}
      spent={totals.spent}
      prices={HEIDBUCHEL_PRICES}
      pickup={orderPrintenRows(printenPickup(stock), itemOrder)}
      photos={await listPrintenPhotoStamps()}
      photoUpload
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
