import type { ReactNode } from "react"
import type { Metadata } from "next"
import Link from "next/link"
import { cookies } from "next/headers"
import { connection } from "next/server"
import { Suspense } from "react"

import { FinanceIdleLock } from "@/components/finance-idle-lock"
import { FinanceLock } from "@/components/finance-lock"
import { FINANCE_COOKIE, financeGateConfig, readFinanceGate } from "@/lib/finance-gate"
import { combinedFinance, FINANCE_LABELS, FINANCE_YEARS, financeReport, periodYear, selectedFinanceYear, type FinanceEntry, type FinanceReport } from "@/lib/finance-report"
import { ReceiptInbox } from "@/components/receipt-inbox"
import { listReceipts } from "@/lib/receipt-store"
import { vorsteuerFromPapers } from "@/lib/receipt-sort"
import { papersHint, taxPicture, type TaxMonth, type TaxNotice } from "@/lib/tax-papers"
import { GARTEN_DATEV } from "@/lib/garten-datev"
import { invoiceTotals, type Invoice } from "@/lib/invoice-math"
import { listInvoices } from "@/lib/invoices"
import { listLedgerEntries } from "@/lib/printen-ledger"
import { formatPrice } from "@/lib/product-types"

export const metadata: Metadata = {
  title: FINANCE_LABELS.title,
}

export default function FinancePage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string }>
}) {
  return (
    <Suspense fallback={null}>
      <Locked searchParams={searchParams} />
    </Suspense>
  )
}

async function Locked({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  await connection()
  const token = (await cookies()).get(FINANCE_COOKIE)?.value
  const open = await readFinanceGate(token, process.env.SESSION_SECRET ?? "")
  if (!open || !financeGateConfig().hash) return <FinanceLock />
  return <Report searchParams={searchParams} />
}

async function Report({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  const [{ year }, ledger, invoices] = await Promise.all([
    searchParams,
    listLedgerEntries(),
    listInvoices(),
  ])
  const broetli = broetliEntries(invoices)
  const printen = ledger.map((entry) => ({ kind: entry.kind, sort: entry.sort, party: entry.party, amount: entry.amount }))
  const selected = selectedFinanceYear(year)
  const period = periodYear(selected)
  const broetliReport = financeReport(broetli, period)
  const printenReport = financeReport(printen, period)
  const gartenReport = financeReport(GARTEN_DATEV, period)
  const report = combinedFinance([broetliReport, printenReport, gartenReport])
  const papers = taxPicture(selected)
  const vorsteuer = vorsteuerFromPapers(papers.months)
  const receipts = await listReceipts()
  return (
    <div className="flex flex-col gap-6">
      <FinanceIdleLock />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{FINANCE_LABELS.title}</h1>
        <nav aria-label={FINANCE_LABELS.year} className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-muted-foreground">{FINANCE_LABELS.year}</span>
          {FINANCE_YEARS.map((item) => (
            <Link
              key={item}
              href={`/finance?year=${item}`}
              className={item === selected ? "rounded-lg bg-foreground px-3 py-2 text-sm text-background" : "rounded-lg px-3 py-2 text-sm ring-1 ring-foreground/15"}
            >
              {item}
            </Link>
          ))}
        </nav>
      </div>
      <ReceiptInbox year={selected} datev={vorsteuer.amount} datevKnown={vorsteuer.known} rows={receipts} />
      <Papers year={selected} months={papers.months} notices={papers.notices} />
      <Books title={FINANCE_LABELS.total} report={report} tax />
      <Books title={FINANCE_LABELS.broetli} report={broetliReport} />
      <Books title={FINANCE_LABELS.printen} report={printenReport} />
      <Books title={FINANCE_LABELS.garten} report={gartenReport} />
    </div>
  )
}

function Papers({ year, months, notices }: { year: number; months: TaxMonth[]; notices: TaxNotice[] }) {
  return (
    <div className="flex flex-col gap-6">
      <h2 className="text-lg font-semibold">Auswertungen und Bescheide</h2>
      <p className="text-sm text-muted-foreground">{papersHint(year, months.length, notices.length)}</p>
      {months.map((item) => (
        <section key={item.month} className="overflow-x-auto rounded-xl bg-card p-4 ring-1 ring-foreground/10">
          <h3 className="text-sm font-semibold">{monthLabel(item.month)}</h3>
          <p className="pb-2 text-xs text-muted-foreground">
            {item.source}, {item.form}, Stand {dotted(item.issuedOn)}. Vorläufig.
          </p>
          <table className="summary-zebra w-full text-left text-sm">
            <tbody>
              {item.lines.map((line) => (
                <tr key={line.label} className="border-t">
                  <td className="py-2 pr-3">{line.label}</td>
                  <td className="py-2 text-right tabular-nums">{formatPrice(line.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
      {notices.map((item) => (
        <section key={`${item.documentDate}-${item.type}`} className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
          <h3 className="text-sm font-semibold">{item.type}</h3>
          <p className="pb-2 text-xs text-muted-foreground">
            {item.authority}, Dokument {dotted(item.documentDate)}, Steuerjahr {item.taxYear}
          </p>
          <p className="text-sm">{item.status}</p>
          <p className="pt-1 text-sm tabular-nums">{formatPrice(item.amountEuro)}</p>
          <p className="pt-2 text-sm text-muted-foreground">{item.note}</p>
        </section>
      ))}
    </div>
  )
}

function monthLabel(month: string) {
  const [year, index] = month.split("-")
  const date = new Date(Date.UTC(Number(year), Number(index) - 1, 1))
  return new Intl.DateTimeFormat("de-DE", { month: "long", year: "numeric", timeZone: "UTC" }).format(date)
}

function dotted(iso: string) {
  const [year, month, day] = iso.split("-")
  return day ? `${day}.${month}.${year}` : `${month}.${year}`
}

function broetliEntries(invoices: Invoice[]): FinanceEntry[] {
  return invoices.flatMap((invoice) => {
    if (invoice.source !== "subscription") return []
    const sort = /^\d{4}-\d{2}-\d{2}$/.test(invoice.periodTo) ? invoice.periodTo : invoice.issuedOn
    const amount = invoiceTotals(invoice.lines).total
    if (!amount) return []
    return [{ kind: "sale", sort, party: "Brötli", amount }]
  })
}

function Books({ title, report, tax = false }: { title: string; report: FinanceReport; tax?: boolean }) {
  return (
    <div className="flex flex-col gap-6">
      <h2 className="text-lg font-semibold">{title}</h2>
      <Sheet title={FINANCE_LABELS.income}>
        {report.revenues.map((line) => (
          <Row key={line.category} label={line.category} value={line.net} />
        ))}
        <Row label={FINANCE_LABELS.sum} value={report.revenueNet} strong />
      </Sheet>
      <Sheet title={FINANCE_LABELS.expenses}>
        {report.expenses.map((line) => (
          <Row key={line.category} label={line.category} value={line.net} />
        ))}
        <Row label={FINANCE_LABELS.sum} value={report.expenseNet} strong />
      </Sheet>
      <Sheet title={FINANCE_LABELS.profitSheet}>
        <Row label={FINANCE_LABELS.profit} value={report.profit} strong />
      </Sheet>
      {tax ? <VatTable report={report} /> : null}
    </div>
  )
}

function VatTable({ report }: { report: FinanceReport }) {
  return (
    <Sheet title={FINANCE_LABELS.vat}>
      <Row label={FINANCE_LABELS.kz86} value={report.revenue7} />
      <Row label={FINANCE_LABELS.tax7} value={report.revenueVat7} />
      <Row label={FINANCE_LABELS.kz81} value={report.revenue19} />
      <Row label={FINANCE_LABELS.tax19} value={report.revenueVat19} />
      <Row label={FINANCE_LABELS.kz66} value={report.inputVat} />
      <Row label={FINANCE_LABELS.payable} value={report.vatPayable} strong />
      <Row label={FINANCE_LABELS.surplus} value={report.vatSurplus} strong />
    </Sheet>
  )
}

function Sheet({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="overflow-x-auto rounded-xl bg-card p-4 ring-1 ring-foreground/10">
      <h2 className="pb-2 text-sm font-semibold">{title}</h2>
      <table className="summary-zebra w-full text-left text-sm">
        <thead>
          <tr className="text-muted-foreground">
            <th className="pb-2 font-medium">{FINANCE_LABELS.category}</th>
            <th className="pb-2 text-right font-medium">{FINANCE_LABELS.amount}</th>
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </section>
  )
}

function Row({ label, value, strong }: { label: string; value: number; strong?: boolean }) {
  return (
    <tr className={strong ? "border-t font-medium" : "border-t"}>
      <td className="py-2 pr-3">{label}</td>
      <td className="py-2 text-right tabular-nums">{formatPrice(value)}</td>
    </tr>
  )
}

function round(value: number) {
  return Math.round(value * 100) / 100
}
