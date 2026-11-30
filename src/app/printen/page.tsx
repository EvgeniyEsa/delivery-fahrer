import { connection } from "next/server"
import { Suspense } from "react"

import { logoutPrinten } from "@/app/printen/actions"
import { PrintenLedgerBoard } from "@/components/printen-ledger-board"
import { PrintenLoginForm } from "@/components/printen-login-form"
import { ledgerStock, ledgerTotals, listLedgerEntries } from "@/lib/printen-ledger"
import { HEIDBUCHEL_PRICES } from "@/lib/printen-prices"
import { hasPrintenSession } from "@/lib/printen-session"

export default function PrintenPage() {
  return (
    <Suspense fallback={<main className="mx-auto flex min-h-full w-full max-w-md flex-1 flex-col justify-center px-4 py-10 text-sm text-muted-foreground">Открываем учёт…</main>}>
      <PrintenBody />
    </Suspense>
  )
}

async function PrintenBody() {
  await connection()
  if (!(await hasPrintenSession())) {
    return (
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-4 py-10">
        <div className="flex flex-col gap-2">
          <h1 className="text-3xl font-semibold tracking-tight">Учёт Printen</h1>
          <p className="text-sm text-muted-foreground">Вход для Printen. Другие разделы отсюда не открываются.</p>
        </div>
        <PrintenLoginForm />
      </main>
    )
  }

  const entries = (await listLedgerEntries())
    .map((item, index) => ({ item, index }))
    .sort((left, right) => right.item.sort.localeCompare(left.item.sort) || left.index - right.index)
    .map(({ item }) => item)
  const totals = ledgerTotals(entries)

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-8">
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
      <PrintenLedgerBoard
        entries={entries}
        stock={ledgerStock(entries)}
        purchases={totals.purchases}
        expenses={totals.expenses}
        sales={totals.sales}
        spent={totals.spent}
        prices={HEIDBUCHEL_PRICES}
        canDelete={false}
      />
    </main>
  )
}
