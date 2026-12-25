import { connection } from "next/server"
import { Suspense } from "react"

import { logoutPrinten } from "@/app/printen/actions"
import { loadAmazonSpOrders } from "@/app/(dashboard)/amazon/orders/actions"
import { AmazonOrderLedger } from "@/components/amazon-order-ledger"
import { amazonOrdersTotal } from "@/lib/amazon-sp-order-view"
import { PrintenLedgerBoard } from "@/components/printen-ledger-board"
import { PrintenPortalNav } from "@/components/printen-portal-nav"
import { PrintenLoginForm } from "@/components/printen-login-form"
import { PrintenOrders } from "@/components/printen-orders"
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
import { HEIDBUCHEL_PRICES } from "@/lib/printen-prices"
import { listPrintenPhotoStamps } from "@/lib/printen-photos"
import { hasPrintenSession } from "@/lib/printen-session"

const TABS = ["all", "driver", "purchase", "sale", "expense", "bestellungen", "amazon"] as const

export default function PrintenPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; date?: string; kunde?: string }>
}) {
  return (
    <Suspense fallback={<main className="mx-auto flex min-h-full w-full max-w-md flex-1 flex-col justify-center px-4 py-10 text-sm text-muted-foreground">Anmeldung wird geladen…</main>}>
      <PrintenBody searchParams={searchParams} />
    </Suspense>
  )
}

async function PrintenBody({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; date?: string; kunde?: string }>
}) {
  await connection()
  if (!(await hasPrintenSession())) {
    return (
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-4 py-10">
        <div className="flex flex-col gap-2">
          <h1 className="text-3xl font-semibold tracking-tight">Вход</h1>
          <p className="text-sm text-muted-foreground">Вход Printen. Логин — почта Тараса, остаётся прежний пароль.</p>
        </div>
        <PrintenLoginForm />
      </main>
    )
  }

  const ledger = await listLedgerEntries()
  const receipts = await expandBakeryReceipts(await listReceipts())
  const entries = printenAccountEntries(await listAuszugLines(), receipts, ledger, await listAuszugReceiptLinks())
    .map((item, index) => ({ item, index }))
    .sort((left, right) => right.item.sort.localeCompare(left.item.sort) || left.index - right.index)
    .map(({ item }) => item)
  const totals = printenFinanceTotals(entries)
  const itemOrder = await readPrintenItemOrder()
  const names = await readPrintenNames()
  const stock = orderPrintenRows(
    omitHiddenPrinten(applyPrintenNames(ledgerStock(ledger), names), await readHiddenPrinten()),
    itemOrder,
  )
  const params = await searchParams
  const requested = params.kunde ? "bestellungen" : params.tab
  const tab = TABS.find((item) => item === requested) ?? "bestellungen"
  const amazonOrders = tab === "amazon" ? null : await loadAmazonSpOrders()
  const amazonSales = amazonOrders?.ok ? amazonOrdersTotal(amazonOrders.orders) : 0

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">Учёт Printen</h1>
          <p className="text-sm text-muted-foreground">Printen</p>
        </div>
        <form action={logoutPrinten}>
          <button type="submit" className="text-sm text-muted-foreground">
            Выйти
          </button>
        </form>
      </div>
      {tab === "amazon" ? (
        <div className="flex flex-col gap-4 md:flex-row md:items-start md:gap-6">
          <PrintenPortalNav active="amazon" />
          <div className="min-w-0 flex-1">
            <AmazonOrderLedger />
          </div>
        </div>
      ) : (
      <PrintenLedgerBoard
        entries={entries}
        stock={stock}
        purchases={totals.purchases}
        expenses={totals.expenses}
        sales={amazonSales}
        amazonOrders={amazonOrders?.ok ? amazonOrders.orders : []}
        receiptVatRows={printenAccountVatRows(receipts, ledger)}
        vatYear={printenVatYear()}
        netProfit={printenAccountProfit(amazonSales, totals.spent)}
        saleRows={amazonSaleLines()}
        spent={totals.spent}
        prices={HEIDBUCHEL_PRICES}
        pickup={orderPrintenRows(printenPickup(stock), itemOrder)}
        editableRemainders={false}
        tab={tab}
        ordersHref="/printen"
        orders={tab === "bestellungen" ? <PrintenOrders date={params.date} /> : null}
        photos={await listPrintenPhotoStamps()}
        photoUpload
      />
      )}
    </main>
  )
}
