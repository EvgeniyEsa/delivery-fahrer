import type { ReactNode } from "react"
import type { Metadata } from "next"
import { cookies } from "next/headers"
import { connection } from "next/server"
import { Suspense } from "react"

import { amazonPayoutDates, getAmazonBalances, nextAmazonPayoutDate } from "@/lib/amazon-balance"
import { printenTaxLinesFromAmazonInvoices, type PrintenTaxLine } from "@/lib/printen-tax"
import { isReceiptCategory, isReceiptVatRate } from "@/lib/receipt-sort"
import { readSavedAmazonOrders } from "@/lib/amazon-sp-api"
import { AMAZON_ORDERS_CACHE_NOTE } from "@/lib/amazon-sp-order-view"
import { FinanceAmazonBalance } from "@/components/finance-amazon-balance"
import { FinanceAmazonLive } from "@/components/finance-amazon-live"
import { FinanceColumn, FinanceColumnHead, FinanceColumns, FinanceExpand } from "@/components/finance-columns"
import { FINANCE_OPEN_COOKIE, rememberedFinanceOpen } from "@/lib/finance-expand"
import { FinanceIdleLock } from "@/components/finance-idle-lock"
import { FinanceLock } from "@/components/finance-lock"
import { FinanceTabs } from "@/components/finance-tabs"
import { FINANCE_COOKIE, financeGateConfig, readFinanceGate } from "@/lib/finance-gate"
import { FinanceQuarterNav, FinanceYearNav } from "@/components/finance-year"
import { financeAmazonResult } from "@/lib/finance-amazon"
import { amazonSettlementExpenseBooks, withAmazonSettlementAuszugLines } from "@/lib/amazon-settlement-report"
import { amazonFinanceBooks, combinedFinance, FINANCE_LABELS, FINANCE_YEAR_COOKIE, financeReport, matchedAuszugExpenseEntries, rememberedFinanceYear, type FinanceEntry, type FinanceReport } from "@/lib/finance-report"
import { FINANCE_QUARTER_COOKIE, financeDateInPeriod, financePeriodLabel, periodFinance, rememberedFinanceQuarter } from "@/lib/finance-quarter"
import { AuszugInbox } from "@/components/auszug-inbox"
import { AuszugJumpArrow } from "@/components/auszug-jump-arrow"
import { ReceiptInbox } from "@/components/receipt-inbox"
import { FinanceUploadHoldPanel } from "@/components/finance-upload-hold"
import { readFinanceUploadBook, restoreFinanceUpload } from "@/lib/finance-upload-hold"
import { matchAuszug } from "@/lib/finance-auszug"
import { applyManualAuszugLinks } from "@/lib/auszug-receipt-link"
import { listAuszugReceiptLinks } from "@/lib/auszug-receipt-link-store"
import { auszugBankTone, bankBreakdown, gartenTaxLines } from "@/lib/finance-bank"
import { listAuszugFiles, listAuszugLines, listAuszugReplacements, restoreMissingAuszugLines } from "@/lib/finance-auszug-store"
import { readReceiptParseCache } from "@/lib/receipt-parse-cache"
import { expandBakeryReceipts } from "@/lib/receipt-split-store"
import { listReceipts } from "@/lib/receipt-store"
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
  searchParams: Promise<{ year?: string; quarter?: string }>
}) {
  return (
    <Suspense fallback={null}>
      <Locked searchParams={searchParams} />
    </Suspense>
  )
}

async function Locked({ searchParams }: { searchParams: Promise<{ year?: string; quarter?: string }> }) {
  await connection()
  const token = (await cookies()).get(FINANCE_COOKIE)?.value
  const open = await readFinanceGate(token, process.env.SESSION_SECRET ?? "")
  if (!open || !financeGateConfig().hash) return <FinanceLock />
  return <Report searchParams={searchParams} />
}

async function Report({ searchParams }: { searchParams: Promise<{ year?: string; quarter?: string }> }) {
  const [{ year, quarter }, ledger, invoices, jar, storedReceipts] = await Promise.all([
    searchParams,
    listLedgerEntries(),
    listInvoices(),
    cookies(),
    listReceipts(),
  ])
  const broetli = broetliEntries(invoices)
  const printen = ledger.map((entry) => ({ kind: entry.kind, sort: entry.sort, party: entry.party, amount: entry.amount }))
  const amazonBooks = amazonFinanceBooks({ receipts: storedReceipts, invoices })
  const selected = rememberedFinanceYear(year, jar.get(FINANCE_YEAR_COOKIE)?.value)
  const selectedQuarter = rememberedFinanceQuarter(quarter, jar.get(FINANCE_QUARTER_COOKIE)?.value)
  const selectedOpen = rememberedFinanceOpen(jar.get(FINANCE_OPEN_COOKIE)?.value)
  const period = periodFinance(selected, selectedQuarter)
  const periodLabel = financePeriodLabel(selected, selectedQuarter)
  const broetliReport = financeReport([...broetli, ...amazonBooks.lieferung], period)
  const settlementExpenses = amazonSettlementExpenseBooks(storedReceipts, printen).filter((row) => financeDateInPeriod(row.sort, period))
  const printenReport = financeReport([...printen, ...amazonBooks.printen, ...settlementExpenses], period)
  const gartenReport = financeReport(GARTEN_DATEV, period)
  const papers = taxPicture(selected)
  const paperMonths = papers.months.filter((item) => financeDateInPeriod(`${item.month}-01`, period))
  await restoreMissingAuszugLines()
  const [auszugLines, auszugFiles, auszugReplacements, amazonOrders, parseCache, amazonBalances] = await Promise.all([
    listAuszugLines(),
    listAuszugFiles(),
    listAuszugReplacements(),
    readSavedAmazonOrders(),
    readReceiptParseCache(),
    getAmazonBalances(),
  ])
  const receipts = await expandBakeryReceipts(storedReceipts, parseCache)
  const receiptLinks = await listAuszugReceiptLinks()
  const auszugReceipts = receipts.map((row) => ({
    id: row.id,
    date: row.date,
    dateRecognized: row.dateRecognized,
    gross: row.gross,
    seller: row.seller,
    fileName: row.fileName,
    invoiceNumber: row.invoiceNumber,
    category: row.category,
    column: row.column,
  }))
  const auszug = applyManualAuszugLinks(matchAuszug(withAmazonSettlementAuszugLines(auszugLines, receipts), auszugReceipts), receiptLinks, auszugReceipts)
  const bookedEntries = [...broetli, ...amazonBooks.lieferung, ...printen, ...amazonBooks.printen, ...settlementExpenses, ...GARTEN_DATEV]
  const report = combinedFinance([
    broetliReport,
    printenReport,
    gartenReport,
    financeReport(matchedAuszugExpenseEntries(auszug.lines, bookedEntries, period), period),
  ])
  const uploadHolds = await readFinanceUploadBook()
  const lieferungHold = restoreFinanceUpload(uploadHolds, "lieferung")
  const gartenHold = restoreFinanceUpload(uploadHolds, "garten")
  const printenHold = restoreFinanceUpload(uploadHolds, "printen")
  const receiptFiles = Object.fromEntries(receipts.map((row) => [row.id, row.fileName || `${row.id}.pdf`]))
  const amazon = financeAmazonResult({
    year: selected,
    quarter: selectedQuarter,
    orders: amazonOrders.ok ? amazonOrders.orders : [],
    lines: auszugLines,
  })
  const receiptCategory = new Map(receipts.map((row) => [row.id, row.category]))
  const receiptRate = new Map(receipts.map((row) => [row.id, row.rate]))
  const taxLines: PrintenTaxLine[] = printenTaxLinesFromAmazonInvoices(
    auszug.lines.map((line) => {
      const receiptId = line.receiptId ? line.receiptId.split(":")[0] ?? line.receiptId : ""
      const category = line.softwareExpense === true ? "software" : line.receiptId ? receiptCategory.get(line.receiptId) ?? receiptCategory.get(receiptId) : undefined
      const rate = line.softwareExpense === true ? 0 : line.receiptId ? receiptRate.get(line.receiptId) ?? receiptRate.get(receiptId) : undefined
      return {
        ...line,
        receiptCategory: category && isReceiptCategory(category) ? category : undefined,
        receiptRate: isReceiptVatRate(rate) ? rate : undefined,
      }
    }),
    receipts,
  )
  return (
    <div className="flex min-w-0 max-w-full flex-col gap-6">
      <FinanceIdleLock />
      <AuszugJumpArrow />
      <header data-finance-header="" className="relative z-20 flex flex-col gap-4">
        <FinanceTabs current="bericht" />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">{FINANCE_LABELS.title}</h1>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-muted-foreground">{FINANCE_LABELS.year}</span>
            <FinanceYearNav year={selected} quarter={selectedQuarter} />
            <span className="text-sm text-muted-foreground">Квартал</span>
            <FinanceQuarterNav year={selected} quarter={selectedQuarter} />
          </div>
        </div>
      </header>
      <FinanceExpand initialOpen={selectedOpen}>
      <div data-finance-amazon="">
        <FinanceAmazonLive
          year={selected}
          quarter={selectedQuarter}
          periodLabel={periodLabel}
          result={amazon}
          error={amazonOrders.ok ? "" : amazonOrders.error}
          cacheNote={amazonOrders.ok && amazonOrders.fromCache ? AMAZON_ORDERS_CACHE_NOTE : ""}
          balance={<FinanceAmazonBalance balances={amazonBalances.ok ? { ...amazonBalances, nextPayoutDate: nextAmazonPayoutDate(amazonBalances.nextPayoutDate, amazonPayoutDates(auszugLines), new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Berlin" })) } : amazonBalances} />}
          taxLines={taxLines}
        />
      </div>
      <FinanceColumns>
        <FinanceColumn column="lieferung" className="flex w-full min-w-0 max-w-full flex-col gap-4 rounded-xl bg-[#fde4d8] p-3 ring-1 ring-foreground/10">
          <FinanceColumnHead column="lieferung" title="Brötli" />
          <div data-finance-slot="auszug" className="h-full min-w-0">
            <AuszugInbox year={selected} period={period} lines={auszug.lines} files={auszugFiles.filter((file) => file.column === "lieferung")} replacements={auszugReplacements.filter((row) => row.column === "lieferung")} part="upload" column="lieferung" documents={receiptFiles} />
          </div>
          <div data-finance-slot="upload-hold" className="h-full min-w-0 empty:hidden">
            <FinanceUploadHoldPanel hold={lieferungHold} rows={receipts} auszug={auszug.receipts} />
          </div>
          <div data-finance-slot="receipts" className="h-full min-w-0">
            <ReceiptInbox year={selected} period={period} rows={receipts} auszug={auszug.receipts} scope="lieferung" holdActive={lieferungHold != null} />
          </div>
          <div data-finance-slot="table" className="h-full min-w-0 empty:hidden lg:block">
            <AuszugInbox year={selected} period={period} lines={auszug.lines} files={auszugFiles.filter((file) => file.column === "lieferung")} replacements={auszugReplacements.filter((row) => row.column === "lieferung")} part="table" column="lieferung" documents={receiptFiles} />
          </div>
          <div data-finance-slot="tax" className="hidden lg:block" />
          <div data-finance-slot="books" className="h-full min-w-0">
            <Books title={FINANCE_LABELS.broetli} report={broetliReport} />
          </div>
        </FinanceColumn>
        <FinanceColumn column="garten" className="flex w-full min-w-0 max-w-full flex-col gap-4 rounded-xl bg-[#e4f0df] p-3 ring-1 ring-foreground/10">
          <FinanceColumnHead column="garten" title="Gartenarbeit" />
          <div data-finance-slot="auszug" className="h-full min-w-0">
            <AuszugInbox year={selected} period={period} lines={auszug.lines} files={auszugFiles.filter((file) => file.column === "garten")} replacements={auszugReplacements.filter((row) => row.column === "garten")} part="upload" column="garten" documents={receiptFiles} />
          </div>
          <div data-finance-slot="upload-hold" className="h-full min-w-0 empty:hidden">
            <FinanceUploadHoldPanel hold={gartenHold} rows={receipts} auszug={auszug.receipts} />
          </div>
          <div data-finance-slot="receipts" className="h-full min-w-0">
            <ReceiptInbox year={selected} period={period} rows={receipts} auszug={auszug.receipts} scope="garten" holdActive={gartenHold != null} />
          </div>
          <div data-finance-slot="table" className="h-full min-w-0 empty:hidden lg:block">
            <AuszugInbox year={selected} period={period} lines={auszug.lines} files={auszugFiles.filter((file) => file.column === "garten")} replacements={auszugReplacements.filter((row) => row.column === "garten")} part="table" column="garten" documents={receiptFiles} />
          </div>
          <div data-finance-slot="tax">
            <GartenTax year={selected} period={period} lines={auszug.lines} />
          </div>
          <div data-finance-slot="books" className="h-full min-w-0">
            <Books title={FINANCE_LABELS.garten} report={gartenReport} />
          </div>
        </FinanceColumn>
        <FinanceColumn column="printen" className="flex w-full min-w-0 max-w-full flex-col gap-4 rounded-xl bg-[#f3e6d4] p-3 ring-1 ring-foreground/10">
          <FinanceColumnHead column="printen" title="Brötli Printen" />
          <div data-finance-slot="auszug" className="h-full min-w-0">
            <AuszugInbox year={selected} period={period} lines={auszug.lines} files={auszugFiles.filter((file) => file.column === "printen")} replacements={auszugReplacements.filter((row) => row.column === "printen")} part="upload" column="printen" documents={receiptFiles} />
          </div>
          <div data-finance-slot="upload-hold" className="h-full min-w-0 empty:hidden">
            <FinanceUploadHoldPanel hold={printenHold} rows={receipts} auszug={auszug.receipts} />
          </div>
          <div data-finance-slot="receipts" className="h-full min-w-0">
            <ReceiptInbox year={selected} period={period} rows={receipts} auszug={auszug.receipts} scope="printen" holdActive={printenHold != null} />
          </div>
          <div data-finance-slot="table" className="h-full min-w-0 empty:hidden lg:block">
            <AuszugInbox year={selected} period={period} lines={auszug.lines} files={auszugFiles.filter((file) => file.column === "printen")} replacements={auszugReplacements.filter((row) => row.column === "printen")} part="table" column="printen" documents={receiptFiles} />
          </div>
          <div data-finance-slot="tax" className="hidden lg:block" />
          <div data-finance-slot="books" className="h-full min-w-0">
            <Books title={FINANCE_LABELS.printen} report={printenReport} />
          </div>
        </FinanceColumn>
      </FinanceColumns>
      </FinanceExpand>
      <details data-finance-summary="" className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <summary className="flex cursor-pointer flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          <span className="font-semibold">{FINANCE_LABELS.total}</span>
          <span>{FINANCE_LABELS.income}: {formatPrice(report.revenueNet)}</span>
          <span>{FINANCE_LABELS.expenses}: {formatPrice(report.expenseNet)}</span>
          <span>{FINANCE_LABELS.profit}: {formatPrice(report.profit)}</span>
        </summary>
        <div className="mt-4 flex flex-col gap-4">
          <Books title={FINANCE_LABELS.total} report={report} tax />
          <BankSplit year={selected} period={period} lines={auszug.lines} />
        </div>
      </details>
      <Papers year={selected} months={paperMonths} notices={papers.notices} />
    </div>
  )
}

function BankSplit({ year, period, lines }: { year: number; period: { from: string; to: string }; lines: Array<{ date: string; signed: number; private?: boolean; investment?: boolean; counterparty?: string; purpose?: string; column?: "lieferung" | "garten" | "printen"; bank?: "commerzbank" | "paypal" | "first" | "revolut" }> }) {
  const rows = bankBreakdown(lines, year, period)
  return (
    <section data-finance-banks="" className="overflow-x-auto rounded-xl bg-card p-4 ring-1 ring-foreground/10">
      <h2 className="pb-2 text-sm font-semibold">Банки</h2>
      <table className="summary-zebra w-full text-left text-sm">
        <thead className="text-muted-foreground">
          <tr>
            <th className="pb-2 font-medium">Банк</th>
            <th className="pb-2 font-medium">Колонка</th>
            <th className="pb-2 text-right font-medium">Приход</th>
            <th className="pb-2 text-right font-medium">Инвестиция</th>
            <th className="pb-2 text-right font-medium">Расход</th>
            <th className="pb-2 text-right font-medium">Итого</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.bank} data-auszug-bank={auszugBankTone({ bank: row.bank })} className="border-t">
              <td className="py-2 pr-3">{row.label}</td>
              <td className="py-2 pr-3">{row.columnLabel}</td>
              <td className="py-2 pr-3 text-right tabular-nums">{formatPrice(row.inflow)}</td>
              <td className="py-2 pr-3 text-right tabular-nums">{formatPrice(row.investment)}</td>
              <td className="py-2 pr-3 text-right tabular-nums">{formatPrice(row.outflow)}</td>
              <td className="py-2 text-right tabular-nums">{formatPrice(row.net)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

function GartenTax({ year, period, lines }: { year: number; period: { from: string; to: string }; lines: Array<{ date: string; signed: number; private?: boolean; investment?: boolean; column?: "lieferung" | "garten" | "printen" }> }) {
  const business = gartenTaxLines(lines, year, period)
  const outflow = business.filter((line) => line.signed < 0).reduce((sum, line) => sum + Math.abs(line.signed), 0)
  const inflow = business.filter((line) => line.signed > 0 && line.investment !== true).reduce((sum, line) => sum + line.signed, 0)
  return (
    <p className="text-sm">
      Налог Gartenarbeit по First без приват: приход {formatPrice(inflow)}, расход {formatPrice(outflow)}.
    </p>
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
    <div className="flex h-full flex-col gap-6">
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
