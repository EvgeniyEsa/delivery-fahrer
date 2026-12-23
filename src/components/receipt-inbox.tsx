"use client"

import { useActionState, useEffect, useState, useTransition } from "react"
import { useRouter } from "next/navigation"

import {
  deleteFinanceReceipt,
  readFinanceReceipt,
  saveFinanceReceipt,
  type ReceiptReadState,
  type ReceiptSaveState,
} from "@/app/(dashboard)/finance/actions"
import { Button } from "@/components/ui/button"
import { FinancePreview } from "@/components/finance-preview"
import { ReceiptCarousel } from "@/components/receipt-carousel"
import { AUSZUG_FLASH_MS, auszugLineSelector, type AuszugReceiptMatch } from "@/lib/finance-auszug"
import { financeFileHref } from "@/lib/finance-preview"
import { bakerySplitDisplay, receiptSplitDisplay } from "@/lib/bakery-split-display"
import { findDuplicateReceipt, receiptDuplicateIds, receiptDuplicateWarning } from "@/lib/receipt-duplicate"
import { RECEIPT_CATEGORIES, RECEIPT_LABELS, receiptCheck, receiptRecordDate, sortReceipts, uploadDay, type ReceiptCategory, type ReceiptRow } from "@/lib/receipt-sort"
import { formatPrice } from "@/lib/product-types"

const SCOPE_CATEGORIES = {
  lieferung: ["fuel", "ads", "broetli", "other"],
  garten: ["garten"],
  printen: ["printen", "lizenz", "versand", "verpackung", "gebuehr", "werbung"],
} as const

export function ReceiptInbox({
  year,
  datev,
  datevKnown,
  rows,
  auszug = [],
  scope = "lieferung",
}: {
  year: number
  datev: number
  datevKnown: boolean
  rows: Array<ReceiptRow & { fileName?: string; invoiceNumber?: string }>
  auszug?: AuszugReceiptMatch[]
  scope?: keyof typeof SCOPE_CATEGORIES
}) {
  const [read, readAction, reading] = useActionState(readFinanceReceipt, null)
  const [file, setFile] = useState<File | null>(null)
  const [readPending, startRead] = useTransition()
  const readBusy = reading || readPending
  const [saved, saveAction, saving] = useActionState(
    async (previous: ReceiptSaveState, formData: FormData) => {
      if (file) formData.set("receipt", file)
      return saveFinanceReceipt(previous, formData)
    },
    null,
  )
  const router = useRouter()
  useEffect(() => {
    if (!saved?.ok || saved.added < 1 || !saved.auszugLineId) return
    const id = saved.auszugLineId
    let stopped = false
    router.refresh()
    const started = Date.now()
    const look = () => {
      if (stopped) return
      const row = document.querySelector(auszugLineSelector(id))
      if (row instanceof HTMLElement) {
        row.scrollIntoView({ behavior: "smooth", block: "center" })
        row.setAttribute("data-auszug-flash", "1")
        window.setTimeout(() => row.removeAttribute("data-auszug-flash"), AUSZUG_FLASH_MS)
        return
      }
      if (Date.now() - started < 4000) window.setTimeout(look, 150)
    }
    const handle = window.setTimeout(look, 50)
    return () => {
      stopped = true
      window.clearTimeout(handle)
    }
  }, [router, saved])
  const allowed = SCOPE_CATEGORIES[scope]
  const visible = sortReceipts(rows.filter((row) => row.date.startsWith(`${year}-`) && (allowed as readonly string[]).includes(row.category)))
  const duplicates = receiptDuplicateIds(rows)
  const check = receiptCheck(datev, visible, year)

  return (
    <section className="flex h-full min-w-0 max-w-full flex-col gap-4 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
      <h2 className="font-medium">Чеки</h2>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(event) => {
          event.preventDefault()
          if (!file) return
          const data = new FormData()
          data.set("receipt", file)
          startRead(() => {
            readAction(data)
          })
        }}
      >
        <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm">
          Файл
          <input
            name="receipt"
            type="file"
            accept="application/pdf,.pdf,image/jpeg,.jpg,.jpeg,image/png,.png,application/zip,.zip"
            required
            onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            className="h-10 rounded-lg border bg-background px-2 text-sm file:mr-3 file:border-0 file:bg-transparent file:text-sm"
          />
          {file ? <span className="truncate text-xs text-muted-foreground">{file.name}</span> : null}
        </label>
        <Button type="submit" className="h-10" disabled={readBusy || !file}>
          {readBusy ? "Читаю…" : "Прочитать"}
        </Button>
      </form>
      {read && !read.ok ? <p className="text-sm text-destructive">{read.error}</p> : null}
      {saved?.ok && saved.added > 0 ? <p className="text-sm text-green-700">Чек записан.</p> : null}
      {saved?.ok && saved.skipped > 0 ? (
        <p className="rounded-md bg-red-600 px-3 py-2 text-sm font-semibold text-white">
          {saved.existing ? receiptDuplicateWarning(saved.existing) : "Этот чек уже есть в книге. Повтор не записан."}
        </p>
      ) : null}
      {saved && !saved.ok ? <p className="text-sm text-destructive">{saved.error}</p> : null}
      {read?.ok && Array.isArray(read.entries) ? <ReceiptQueue key={read.entries.map((item) => item.entry).join("|")} read={read} action={saveAction} saving={saving} saved={saved} scope={scope} allowed={allowed} rows={rows} /> : null}
      <div className="grid gap-2 text-sm sm:grid-cols-3">
        {scope === "lieferung" ? (
          <p>DATEV, Kz 66, Vorsteuer: {datevKnown ? formatPrice(check.datev) : "в Auswertung нет строки Vorsteuer"}</p>
        ) : (
          <p>DATEV, Kz 66, Vorsteuer: сверка стоит в колонке Brötli</p>
        )}
        <p>Mehrwertsteuer по загруженным чекам: {formatPrice(check.receipts)}</p>
        <p>Разница: {scope === "lieferung" && datevKnown ? formatPrice(check.gap) : "—"}</p>
      </div>
      {visible.length > 0 ? (
        <ReceiptCarousel
          items={visible}
          render={(row, place) => {
            const split = receiptSplitDisplay(rows, row)
            return (
            <div className={duplicates.has(row.id) ? "flex h-full w-40 flex-col items-center gap-1 rounded-md bg-red-600 p-1 text-white" : "flex h-full w-40 flex-col items-center gap-1"}>
              <FinancePreview
                href={financeFileHref("receipt", row.id)}
                name={row.fileName || `${row.id}.pdf`}
                label={row.seller || "Чек"}
                size="small"
              />
              <div data-carousel-caption="" className="h-24 w-40 overflow-hidden text-center text-xs">
                <p>{row.date}</p>
                <p className="truncate">{row.seller}</p>
                <p className="tabular-nums">{formatPrice(row.gross)}</p>
                {duplicates.has(row.id) ? <p className="font-semibold">Дубликат{row.invoiceNumber ? ` ${row.invoiceNumber}` : ""}</p> : null}
                {place === "center" ? (
                  <>
                    <AuszugMark match={auszug.find((item) => item.receiptId === row.id) ?? null} />
                    <DeleteReceipt id={row.id} />
                  </>
                ) : null}
              </div>
              {split ? <SplitAmounts broetli={split.broetli} printen={split.printen} /> : null}
            </div>
            )
          }}
        />
      ) : (
        <p className="text-sm text-muted-foreground">За {year} год чеков в этой книге ещё нет.</p>
      )}
    </section>
  )
}

function SplitAmounts({
  broetli,
  printen,
  total,
}: {
  broetli: number | null
  printen: number | null
  total?: number | null
}) {
  return (
    <div className="flex w-full flex-col gap-1">
      {total != null ? <p className="rounded-md bg-muted px-2 py-1 text-sm">Итого: {formatPrice(total)}</p> : null}
      {printen != null ? <p className="rounded-md bg-[#f3e6d4] px-2 py-1 text-xs font-semibold text-foreground">Printen: {formatPrice(printen)}</p> : null}
      {broetli != null ? <p className="rounded-md bg-[#fde4d8] px-2 py-1 text-xs font-semibold text-foreground">Brötchen: {formatPrice(broetli)}</p> : null}
    </div>
  )
}

function AuszugMark({ match }: { match: AuszugReceiptMatch | null }) {
  if (!match) return <span className="text-muted-foreground">Выписка не загружена</span>
  const tone = match.status === "matched" ? "text-green-700" : match.status === "amount" ? "text-amber-800" : "text-muted-foreground"
  return <span className={tone}>{match.note}</span>
}

function DeleteReceipt({ id }: { id: string }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  return (
    <button
      type="button"
      disabled={pending}
      className="text-xs text-destructive underline-offset-2 hover:underline"
      onClick={() => {
        if (!window.confirm("Удалить этот чек?")) return
        start(async () => {
          await deleteFinanceReceipt(id)
          router.refresh()
        })
      }}
    >
      Удалить
    </button>
  )
}

function ReceiptQueue({
  read,
  action,
  saving,
  saved,
  scope,
  allowed,
  rows,
}: {
  read: Extract<ReceiptReadState, { ok: true }>
  action: (formData: FormData) => void
  saving: boolean
  saved: ReceiptSaveState
  scope: keyof typeof SCOPE_CATEGORIES
  allowed: readonly string[]
  rows: Array<ReceiptRow & { fileName?: string; invoiceNumber?: string }>
}) {
  const [index, setIndex] = useState(0)
  useEffect(() => {
    if (saved?.ok) setIndex((current) => current + 1)
  }, [saved])
  const current = read.entries[index]
  if (!current) return null
  return (
    <div className="flex flex-col gap-2">
      {read.entries.length > 1 ? <p className="text-sm text-muted-foreground">Чек {index + 1} из {read.entries.length}: {current.fileName}</p> : null}
      <Confirm key={current.entry} read={current} action={action} saving={saving} scope={scope} allowed={allowed} rows={rows} />
    </div>
  )
}

function Confirm({
  read,
  action,
  saving,
  scope,
  allowed,
  rows,
}: {
  read: Extract<ReceiptReadState, { ok: true }>["entries"][number]
  action: (formData: FormData) => void
  saving: boolean
  scope: keyof typeof SCOPE_CATEGORIES
  allowed: readonly string[]
  rows: Array<ReceiptRow & { fileName?: string; invoiceNumber?: string }>
}) {
  const fallback = scope === "printen" ? "printen" : scope === "garten" ? "garten" : read.category === "broetli" ? "broetli" : ""
  const guessed = read.sure && read.category && ((allowed as readonly string[]).includes(read.category) || read.category === "broetli" || read.category === "printen" || read.category === "verpackung") ? read.category : fallback
  const [category, setCategory] = useState<ReceiptCategory | "">(guessed)
  const [amount, setAmount] = useState(read.amount == null ? "" : String(read.amount))
  const sellerName = read.seller || ""
  const [seller, setSeller] = useState(sellerName)
  const record = receiptRecordDate(read.date, uploadDay())
  const gross = Math.round(Number(amount.replace(",", ".")) * 100) / 100
  const split = bakerySplitDisplay([
    ...(read.broetliAmount != null ? [{ category: "broetli", gross: read.broetliAmount }] : []),
    ...(read.printenAmount != null ? [{ category: "printen", gross: read.printenAmount }] : []),
  ])
  const duplicate = split
    ? findDuplicateReceipt(rows, { date: record.date, category: "broetli", gross: split.broetli, seller, invoiceNumber: read.invoiceNumber }) ??
      findDuplicateReceipt(rows, { date: record.date, category: "printen", gross: split.printen, seller, invoiceNumber: read.invoiceNumber })
    : category && Number.isFinite(gross)
      ? findDuplicateReceipt(rows, { date: record.date, category, gross, seller, invoiceNumber: read.invoiceNumber })
      : null
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="entry" value={read.entry} />
      <input type="hidden" name="invoiceNumber" value={read.invoiceNumber} />
      <p className="text-sm">{read.note}</p>
      {read.broetliAmount != null && read.printenAmount != null ? (
        <div data-receipt-split-preview="">
          <SplitAmounts broetli={read.broetliAmount} printen={read.printenAmount} total={read.amount} />
        </div>
      ) : split ? (
        <div data-receipt-split-preview="">
          <SplitAmounts broetli={split.broetli} printen={split.printen} total={read.amount} />
        </div>
      ) : null}
      {duplicate ? (
        <p className="rounded-md bg-red-600 px-3 py-2 text-sm font-semibold text-white">{receiptDuplicateWarning(duplicate)}</p>
      ) : null}
      <p className="text-sm">
        Дата записи: {record.date}
        {record.recognized ? "" : ". Дата не распознана."}
      </p>
      <input type="hidden" name="date" value={record.date} />
      <input type="hidden" name="dateRecognized" value={record.recognized ? "1" : "0"} />
      <div className="flex flex-wrap gap-3">
        <label className="flex flex-col gap-1 text-sm">
          Категория
          <select
            name="category"
            required
            value={category}
            onChange={(event) => setCategory(event.target.value as ReceiptCategory | "")}
            className="h-10 rounded-lg border bg-background px-2"
          >
            <option value="">Выберите</option>
            {RECEIPT_CATEGORIES.filter((item) => (allowed as readonly string[]).includes(item) || item === guessed).map((item) => (
              <option key={item} value={item}>
                {RECEIPT_LABELS[item]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Сумма, €
          <input
            name="amount"
            inputMode="decimal"
            required
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            className="h-10 w-32 rounded-lg border bg-background px-2"
          />
        </label>
        <label className="flex min-w-40 flex-1 flex-col gap-1 text-sm">
          Продавец
          <input name="seller" value={seller} onChange={(event) => setSeller(event.target.value)} maxLength={80} className="h-10 rounded-lg border bg-background px-2" />
        </label>
      </div>
      <div>
        <Button type="submit" disabled={saving || category === ""}>
          {saving ? "Записываю…" : "Подтвердить и записать"}
        </Button>
      </div>
    </form>
  )
}
