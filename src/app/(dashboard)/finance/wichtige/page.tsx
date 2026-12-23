import type { Metadata } from "next"
import { cookies } from "next/headers"
import { connection } from "next/server"
import { Suspense } from "react"

import { FinanceIdleLock } from "@/components/finance-idle-lock"
import { FinanceLock } from "@/components/finance-lock"
import { FinanceTabs } from "@/components/finance-tabs"
import { WichtigeBoard } from "@/components/wichtige-board"
import { WichtigeLock } from "@/components/wichtige-lock"
import { FINANCE_COOKIE, financeGateConfig, readFinanceGate } from "@/lib/finance-gate"
import { ELSTER_FILE_NAME, WICHTIGE_COOKIE, WICHTIGE_TITLE, addVaultEntry } from "@/lib/wichtige"
import { readWichtigeGate } from "@/lib/wichtige-gate"
import { listVaultEntries, readElsterCertificate, saveVaultEntries } from "@/lib/wichtige-store"

export const metadata: Metadata = {
  title: WICHTIGE_TITLE,
}

export default function WichtigePage() {
  return (
    <Suspense fallback={null}>
      <Locked />
    </Suspense>
  )
}

async function Locked() {
  await connection()
  const jar = await cookies()
  const secret = process.env.SESSION_SECRET ?? ""
  const financeOpen = await readFinanceGate(jar.get(FINANCE_COOKIE)?.value, secret)
  if (!financeOpen || !financeGateConfig().hash) return <FinanceLock />
  const wichtigeOpen = await readWichtigeGate(jar.get(WICHTIGE_COOKIE)?.value, secret)
  return (
    <div className="flex flex-col gap-6">
      <FinanceIdleLock />
      <FinanceTabs current="wichtige" />
      {wichtigeOpen ? <Vault secret={secret} /> : <WichtigeLock />}
    </div>
  )
}

async function Vault({ secret }: { secret: string }) {
  const [stored, certificate] = await Promise.all([
    listVaultEntries(secret),
    readElsterCertificate(),
  ])
  const entries = stored.some((row) => row.id === "elster")
    ? stored
    : addVaultEntry(stored, {
        id: "elster",
        service: "ELSTER",
        login: "",
        password: "",
        note: ELSTER_FILE_NAME,
      })
  if (entries !== stored) await saveVaultEntries(entries, secret)
  return <WichtigeBoard entries={entries} hasCertificate={Boolean(certificate && certificate.length > 0)} />
}
