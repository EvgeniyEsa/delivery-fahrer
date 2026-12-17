import type { Metadata } from "next"
import { connection } from "next/server"
import { redirect } from "next/navigation"
import { Suspense } from "react"

import { logoutPrinten } from "@/app/printen/actions"
import { PrintenPortalNav } from "@/components/printen-portal-nav"
import { PrintenProfitView } from "@/components/printen-profit"
import { hasOfficeSession } from "@/lib/office-session"
import { loadPrintenProfit } from "@/lib/printen-profit"
import { hasPrintenSession } from "@/lib/printen-session"

export const metadata: Metadata = {
  title: "Прибыль",
}

export default function PrintenPortalProfitPage() {
  return (
    <Suspense fallback={<p className="px-4 py-8 text-sm text-muted-foreground">Считаем…</p>}>
      <PortalProfit />
    </Suspense>
  )
}

async function PortalProfit() {
  await connection()
  if (!(await hasPrintenSession()) && !(await hasOfficeSession())) redirect("/printen")
  const profit = await loadPrintenProfit()
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">Учёт Printen</h1>
          <p className="text-sm text-muted-foreground">Чистая прибыль</p>
        </div>
        <form action={logoutPrinten}>
          <button type="submit" className="text-sm text-muted-foreground">
            Выйти
          </button>
        </form>
      </div>
      <div className="flex flex-col gap-4 md:flex-row md:items-start md:gap-6">
        <PrintenPortalNav active="profit" />
        <div className="min-w-0 flex-1">
          <PrintenProfitView profit={profit} />
        </div>
      </div>
    </main>
  )
}
