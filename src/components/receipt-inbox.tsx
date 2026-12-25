"use client"

import { useActionState, useCallback, useEffect, useRef, useState, useTransition } from "react"
import { useRouter } from "next/navigation"

import {
  beginFinanceZipUploadAction,
  clearFinanceUploadHold,
  deleteFinanceReceipt,
  readFinanceReceipt,
  readFinanceReceiptEntry,
  saveFinanceReceipt,
  setFinanceUploadHoldIndex,
  writeFinanceZipChunkAction,
  type ReceiptReadState,
  type ReceiptSaveState,
} from "@/app/(dashboard)/finance/actions"
import { financeZipNeedsChunks, sendFinanceZipChunks } from "@/lib/finance-zip-chunks"
import { Button } from "@/components/ui/button"
import { FinancePreview } from "@/components/finance-preview"
import { ReceiptCarousel } from "@/components/receipt-carousel"
import { AUSZUG_FLASH_MS, auszugLineSelector, type AuszugReceiptMatch } from "@/lib/finance-auszug"
import { COMMERZBANK_PAYMENT_NOTICE, auszugJumpShowsCommerzbankNotice, rememberAuszugJumpTarget } from "@/lib/auszug-jump"
import { financeFileHref } from "@/lib/finance-preview"
import { receiptDraftHref, receiptQueuePreview, receiptQueueShowsSkip } from "@/lib/receipt-queue-preview"
import { bakerySplitDisplay, receiptCardGross, receiptSplitBreakdown, receiptSplitDisplay } from "@/lib/bakery-split-display"
import { findDuplicateReceipt, receiptDuplicateIds, receiptDuplicateWarning } from "@/lib/receipt-duplicate"
import { amazonCsvRead } from "@/lib/amazon-transaction-csv"
import { RECEIPT_UNCLEAR_NOTE } from "@/lib/receipt-photo-blur-note"
import { RECEIPT_CATEGORIES, RECEIPT_LABELS, receiptRecordDate, receiptVat, sortReceipts, uploadDay, type ReceiptCategory, type ReceiptRow } from "@/lib/receipt-sort"
import { financeDateInPeriod } from "@/lib/finance-quarter"
import { formatPrice } from "@/lib/product-types"
import { receiptMatchTextTone } from "@/lib/receipt-match-tone"

export const SCOPE_CATEGORIES = {
  lieferung: ["fuel", "ads", "broetli", "software", "other"],
  garten: ["garten"],
  printen: ["printen", "lizenz", "versand", "verpackung", "gebuehr", "werbung", "fba"],
} as const

export function ReceiptInbox({
  year,
  period,
  rows,
  auszug = [],
  scope = "lieferung",
  holdActive = false,
}: {
  year: number
  period?: { from: string; to: string }
  rows: Array<ReceiptRow & { fileName?: string; invoiceNumber?: string; column?: "lieferung" | "garten" | "printen" }>
  auszug?: AuszugReceiptMatch[]
  scope?: keyof typeof SCOPE_CATEGORIES
  holdActive?: boolean
}) {
  const [read, readAction, reading] = useActionState(readFinanceReceipt, null)
  const [file, setFile] = useState<File | null>(null)
  const [zipUploadId, setZipUploadId] = useState("")
  const [uploadError, setUploadError] = useState("")
  const [uploadStatus, setUploadStatus] = useState("")
  const [previewOpen, setPreviewOpen] = useState(false)
  const [notice, setNotice] = useState<ReceiptSaveState>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const [readPending, startRead] = useTransition()
  const readBusy = reading || readPending
  const [saved, saveAction, saving] = useActionState(
    async (previous: ReceiptSaveState, formData: FormData) => {
      const uploadId = zipUploadId || (read?.ok ? read.zipUploadId ?? "" : "")
      if (uploadId) {
        formData.set("zipUploadId", uploadId)
        formData.set("receiptName", file?.name || (read?.ok ? read.fileName : ""))
      } else if (file) formData.set("receipt", file)
      return saveFinanceReceipt(previous, formData)
    },
    null,
  )
  const router = useRouter()
  const csvSaveKey = useRef("")
  const heldUpload = useRef("")
  useEffect(() => {
    if (read) {
      setPreviewOpen(true)
      setUploadStatus("")
    }
    const id = read?.ok ? read.zipUploadId ?? "" : ""
    if (!id || heldUpload.current === id) return
    heldUpload.current = id
    router.refresh()
  }, [read, router])
  useEffect(() => {
    if (!previewOpen || !read?.ok || !file) return
    const item = read.entries[0]
    if (!item || !amazonCsvRead(item)) return
    const key = `${file.name}:${file.size}:${item.note}`
    if (csvSaveKey.current === key) return
    csvSaveKey.current = key
    const data = new FormData()
    const uploadId = zipUploadId || read.zipUploadId || ""
    if (uploadId) {
      data.set("zipUploadId", uploadId)
      data.set("receiptName", file.name)
    } else data.set("receipt", file)
    data.set("entry", item.entry)
    saveAction(data)
  }, [file, read, saveAction, previewOpen, zipUploadId])
  useEffect(() => {
    if (!saved) return
    if (!saved.ok || (saved.added < 1 && !saved.settlementMatches?.length)) {
      setNotice(saved)
      return
    }
    setNotice(saved.settlementMatches?.length ? saved : null)
    router.refresh()
    if (!saved.auszugLineId) return
    const id = saved.auszugLineId
    rememberAuszugJumpTarget(id, scope)
  }, [router, saved, scope])
  useEffect(() => {
    const ids = saved?.ok ? saved.auszugLineIds ?? [] : []
    if (ids.length === 0) return
    let step = 0
    const show = () => {
      const id = ids[step]
      if (!id) return
      scrollToAuszugLine(id, scope)
      step += 1
    }
    const start = window.setTimeout(show, 400)
    const timer = window.setInterval(() => {
      if (step >= ids.length) {
        window.clearInterval(timer)
        return
      }
      show()
    }, 1600)
    return () => {
      window.clearTimeout(start)
      window.clearInterval(timer)
    }
  }, [saved, scope])
  const allowed = SCOPE_CATEGORIES[scope]
  const [book, setBook] = useState(rows)
  const [gone, setGone] = useState<string[]>([])
  useEffect(() => {
    setBook(rows)
  }, [rows])
  const finishUpload = useCallback(() => {
    setNotice(null)
    setPreviewOpen(false)
    setFile(null)
    setZipUploadId("")
    setUploadError("")
    setUploadStatus("")
    if (fileInput.current) fileInput.current.value = ""
  }, [])
  const span = period ?? { from: `${year}-01-01`, to: `${year}-12-31` }
  const visible = sortReceipts(book.filter((row) => financeDateInPeriod(row.date, span) && receiptShownInScope(row, scope, allowed) && !receiptGone(gone, row.id)))
  const duplicates = receiptDuplicateIds(book)
  const receiptVatTotal = Math.round(visible.filter((row) => row.counted).reduce((sum, row) => sum + row.vat, 0) * 100) / 100

  return (
    <section className="flex h-full min-w-0 max-w-full flex-col gap-4 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
      <h2 className="font-medium">Чеки</h2>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(event) => {
          event.preventDefault()
          if (!file) return
          setNotice(null)
          setPreviewOpen(false)
          setUploadError("")
          setUploadStatus(file.name.toLowerCase().endsWith(".zip") ? "Готовлю архив…" : "Читаю чек…")
          startRead(async () => {
            const data = new FormData()
            if (financeZipNeedsChunks(file)) {
              const uploaded = await sendFinanceZipChunks(
                file,
                beginFinanceZipUploadAction,
                async (id, index, chunk) => {
                  const part = new FormData()
                  part.set("id", id)
                  part.set("index", String(index))
                  part.set("chunk", chunk, `${file.name}.${index}`)
                  return writeFinanceZipChunkAction(part)
                },
                (done, total) => setUploadStatus(`Загружаю архив: ${done} из ${total}`),
              )
              if (!uploaded.ok) {
                setUploadError(uploaded.error)
                setUploadStatus("")
                return
              }
              setZipUploadId(uploaded.id)
              data.set("zipUploadId", uploaded.id)
              data.set("receiptName", file.name)
            } else {
              setZipUploadId("")
              data.set("receipt", file)
            }
            data.set("column", scope)
            if (file.name.toLowerCase().endsWith(".zip")) setUploadStatus("Распаковываю архив…")
            readAction(data)
          })
        }}
      >
        <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm">
          Файл
          <input
            ref={fileInput}
            name="receipt"
            type="file"
            accept="application/pdf,.pdf,image/jpeg,.jpg,.jpeg,image/png,.png,application/zip,.zip,text/csv,.csv,text/plain,.txt,application/xml,.xml,text/xml"
            required
            onChange={(event) => {
              setFile(event.target.files?.[0] ?? null)
            }}
            className="h-10 rounded-lg border bg-background px-2 text-sm file:mr-3 file:border-0 file:bg-transparent file:text-sm"
          />
          {file ? <span className="break-words text-xs text-muted-foreground">{file.name}</span> : null}
        </label>
        <Button type="submit" className="h-10" disabled={readBusy || !file}>
          {readBusy ? "Читаю…" : "Прочитать"}
        </Button>
      </form>
      {uploadError ? <p className="text-sm text-destructive">{uploadError}</p> : null}
      {uploadStatus ? <p className="text-sm text-muted-foreground" data-receipt-upload-status="">{uploadStatus}</p> : null}
      {previewOpen && read && !read.ok ? <p className="text-sm text-destructive">{read.error}</p> : null}
      {notice?.ok && notice.added > 0 ? <p className="text-sm text-green-700">{notice.added > 1 ? `Записано строк: ${notice.added}.` : "Чек записан."}</p> : null}
      {notice?.ok && notice.settlementMatches?.length ? (
        <ul className="flex flex-col gap-1 text-sm" data-amazon-settlement-matches="">
          {notice.settlementMatches.map((row) => (
            <li key={`${row.label}-${row.gross}`}>
              {row.matched && row.lineId ? (
                <button type="button" className="text-green-700 underline-offset-2 hover:underline" onClick={() => scrollToAuszugLine(row.lineId, scope)}>
                  {row.note}
                </button>
              ) : (
                <span className="text-amber-800">{row.note}</span>
              )}
            </li>
          ))}
        </ul>
      ) : null}
      {notice?.ok && notice.skipped > 0 ? (
        <p className="rounded-md bg-red-600 px-3 py-2 text-sm font-semibold text-white">
          {notice.existing ? receiptDuplicateWarning(notice.existing) : "Этот чек уже есть в книге. Повтор не записан."}
        </p>
      ) : null}
      {notice && !notice.ok ? <p className="text-sm text-destructive">{notice.error}</p> : null}
      {previewOpen && read?.ok && Array.isArray(read.entries) && !holdActive ? (
        <ReceiptQueue
          key={`${read.entries.length}:${read.entries[0]?.entry ?? ""}`}
          read={read}
          file={file}
          zipUploadId={zipUploadId || read.zipUploadId || ""}
          action={saveAction}
          saving={saving}
          saved={saved}
          scope={scope}
          allowed={allowed}
          rows={book}
          auszug={auszug}
          onFinished={finishUpload}
          uploadName={file?.name || ""}
        />
      ) : null}
      <p className="text-sm">Mehrwertsteuer по загруженным чекам: {formatPrice(receiptVatTotal)}</p>
      {visible.length > 0 ? (
        <ReceiptCarousel
          items={visible}
          render={(row, place) => {
            const split = receiptSplitDisplay(book, row)
            const breakdown = receiptSplitBreakdown(book, row)
            const match = receiptAuszugMatch(row.id, auszug)
            const matchTone = receiptMatchTextTone(match?.status)
            return (
            <div className={duplicates.has(row.id) ? "flex w-full max-w-full flex-col items-center gap-2 rounded-md bg-red-600 p-2 text-white" : "flex w-full max-w-full flex-col items-center gap-2"}>
              <FinancePreview
                href={financeFileHref("receipt", row.id)}
                name={row.fileName || `${row.id}.pdf`}
                label={row.seller || "Чек"}
                size={place === "center" ? "large" : "small"}
              />
              <div data-carousel-caption="" data-receipt-match={match?.status ?? "open"} className={`w-full max-w-full break-words text-center text-sm ${duplicates.has(row.id) ? "" : matchTone}`}>
                <p>{row.date}</p>
                <p>{row.seller}</p>
                <p className="tabular-nums">{formatPrice(receiptCardGross(book, row))}</p>
                {duplicates.has(row.id) ? <p className="font-semibold">Дубликат{row.invoiceNumber ? ` ${row.invoiceNumber}` : ""}</p> : null}
                {place === "center" ? (
                  <>
                    <AuszugMark match={match} column={scope} />
                    <DeleteReceipt
                      id={row.id}
                      onDeleted={(id) => {
                        setGone((current) => (current.includes(receiptFileKey(id)) ? current : [...current, receiptFileKey(id)]))
                        setBook((current) => dropVisibleReceipt(current, id))
                      }}
                      onFailed={(id) => {
                        setGone((current) => current.filter((item) => item !== receiptFileKey(id)))
                        setBook(rows)
                      }}
                    />
                  </>
                ) : null}
              </div>
              {breakdown.length > 0 ? (
                <div data-receipt-split-breakdown="" className="flex w-full flex-col gap-1">
                  {breakdown.map((line) => (
                    <p key={line} className="rounded-md bg-muted px-2 py-1 text-xs font-semibold text-foreground">{line}</p>
                  ))}
                </div>
              ) : split ? <SplitAmounts broetli={split.broetli} printen={split.printen} /> : null}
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

function scrollToAuszugLine(id: string, column?: string) {
  rememberAuszugJumpTarget(id, column)
  const row = document.querySelector(auszugLineSelector(id))
  if (!(row instanceof HTMLElement)) return
  row.scrollIntoView({ behavior: "smooth", block: "center" })
  row.setAttribute("data-auszug-flash", "1")
  window.setTimeout(() => row.removeAttribute("data-auszug-flash"), AUSZUG_FLASH_MS)
}

function auszugLineVisible(id: string) {
  const row = document.querySelector(auszugLineSelector(id))
  return row instanceof HTMLElement && row.getClientRects().length > 0
}

function AuszugMark({ match, column }: { match: AuszugReceiptMatch | null; column: string }) {
  const [notice, setNotice] = useState(false)
  useEffect(() => {
    if (match?.status !== "matched" || !match.lineId) return
    const id = match.lineId
    rememberAuszugJumpTarget(id, column)
  }, [column, match?.status, match?.lineId])
  if (!match) return <span className="text-muted-foreground">Выписка не загружена</span>
  const tone = match.status === "matched" ? "text-green-700" : match.status === "amount" ? "text-amber-800" : "text-muted-foreground"
  if (match.status === "matched" && match.lineId) {
    return (
      <>
        <button
          type="button"
          data-auszug-jump=""
          className={`${tone} underline-offset-2 hover:underline`}
          onClick={() => {
            if (auszugJumpShowsCommerzbankNotice({ bank: match.bank, column, lineVisible: auszugLineVisible(match.lineId) })) {
              setNotice(true)
              return
            }
            scrollToAuszugLine(match.lineId, column)
          }}
        >
          {match.note}
        </button>
        {notice ? (
          <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-label={COMMERZBANK_PAYMENT_NOTICE} data-commerzbank-notice="">
            <div className="w-full max-w-md rounded-xl bg-card p-4 shadow-lg">
              <p className="text-sm">{COMMERZBANK_PAYMENT_NOTICE}</p>
              <button type="button" className="mt-3 rounded-md border px-3 py-1 text-sm" onClick={() => setNotice(false)}>
                Закрыть
              </button>
            </div>
          </div>
        ) : null}
      </>
    )
  }
  return <span className={tone}>{match.note}</span>
}

function receiptAuszugMatch(receiptId: string, auszug: readonly AuszugReceiptMatch[]) {
  const fileId = receiptId.split(":")[0] ?? receiptId
  return auszug.find((item) => item.receiptId === receiptId)
    ?? auszug.find((item) => item.receiptId === fileId)
    ?? auszug.find((item) => item.receiptId.startsWith(`${fileId}:`) && item.status === "matched")
    ?? null
}

function receiptMatchClosed(receiptId: string, auszug: readonly AuszugReceiptMatch[]) {
  const fileId = receiptId.split(":")[0] ?? receiptId
  return auszug.some((row) => row.status === "matched" && (row.receiptId === receiptId || row.receiptId === fileId || row.receiptId.startsWith(`${fileId}:`)))
}

function queueDuplicate(
  current: Extract<ReceiptReadState, { ok: true }>["entries"][number],
  rows: Array<ReceiptRow & { fileName?: string; invoiceNumber?: string }>,
  scope: keyof typeof SCOPE_CATEGORIES,
) {
  const fallback = scope === "printen" ? "printen" : scope === "garten" ? "garten" : current.category === "broetli" ? "broetli" : ""
  const allowed = SCOPE_CATEGORIES[scope]
  const category = current.sure && current.category && ((allowed as readonly string[]).includes(current.category) || current.category === "broetli" || current.category === "printen" || current.category === "verpackung") ? current.category : fallback
  const record = receiptRecordDate(current.date, uploadDay())
  const split = bakerySplitDisplay([
    ...(current.broetliAmount != null ? [{ category: "broetli", gross: current.broetliAmount }] : []),
    ...(current.printenAmount != null ? [{ category: "printen", gross: current.printenAmount }] : []),
  ])
  if (split) {
    return (
      findDuplicateReceipt(rows, { date: record.date, category: "broetli", gross: split.broetli, seller: current.seller, invoiceNumber: current.invoiceNumber }) ??
      findDuplicateReceipt(rows, { date: record.date, category: "printen", gross: split.printen, seller: current.seller, invoiceNumber: current.invoiceNumber })
    )
  }
  if (!category || current.amount == null) return null
  return findDuplicateReceipt(rows, { date: record.date, category, gross: current.amount, seller: current.seller, invoiceNumber: current.invoiceNumber })
}

function receiptFileKey(id: string) {
  return id.split(":")[0] ?? id
}

function receiptGone(gone: readonly string[], id: string) {
  const fileId = receiptFileKey(id)
  return gone.includes(fileId)
}

function dropVisibleReceipt<T extends { id: string }>(rows: readonly T[], id: string) {
  const receiptId = receiptFileKey(id)
  return rows.filter((row) => row.id !== receiptId && !row.id.startsWith(`${receiptId}:`))
}

function DeleteReceipt({ id, onDeleted, onFailed }: { id: string; onDeleted: (id: string) => void; onFailed: (id: string) => void }) {
  const [pending, start] = useTransition()
  const [error, setError] = useState("")
  return (
    <div className="flex flex-col items-center gap-1">
      <button
        type="button"
        disabled={pending}
        className="text-xs text-destructive underline-offset-2 hover:underline"
        onClick={() => {
          if (!window.confirm("Удалить этот чек?")) return
          start(async () => {
            onDeleted(id)
            try {
              const saved = await deleteFinanceReceipt(id)
              if (!saved.ok) {
                onFailed(id)
                setError(saved.error)
                return
              }
              setError("")
            } catch {
              onFailed(id)
              setError("Чек не удалился. Обновите страницу и нажмите «Удалить» ещё раз.")
            }
          })
        }}
      >
        Удалить
      </button>
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </div>
  )
}

export function ReceiptQueue({
  read,
  file,
  zipUploadId,
  action,
  saving,
  saved,
  scope,
  allowed,
  rows,
  auszug = [],
  onFinished,
  uploadName = "",
  startIndex = 0,
}: {
  read: Extract<ReceiptReadState, { ok: true }>
  file: File | null
  zipUploadId: string
  action: (formData: FormData) => void
  saving: boolean
  saved: ReceiptSaveState
  scope: keyof typeof SCOPE_CATEGORIES
  allowed: readonly string[]
  rows: Array<ReceiptRow & { fileName?: string; invoiceNumber?: string }>
  auszug?: AuszugReceiptMatch[]
  onFinished: () => void
  uploadName?: string
  startIndex?: number
}) {
  const [index, setIndex] = useState(startIndex)
  const [entries, setEntries] = useState(read.entries)
  const [entryError, setEntryError] = useState("")
  const seenSave = useRef(saved)
  useEffect(() => {
    if (saved === seenSave.current) return
    seenSave.current = saved
    if (saved?.ok) setIndex((current) => current + 1)
  }, [saved])
  const current = entries[index]
  const queue = receiptQueuePreview(entries, index)
  const skipDuplicate = () => setIndex((current) => current + 1)
  const finished = useRef(false)
  const [localHref, setLocalHref] = useState("")
  useEffect(() => {
    if (current || finished.current) return
    finished.current = true
    onFinished()
  }, [current, onFinished])
  useEffect(() => {
    if (!current?.pending) return
    let stopped = false
    const data = new FormData()
    if (zipUploadId) {
      data.set("zipUploadId", zipUploadId)
      data.set("receiptName", file?.name || uploadName)
    } else if (file) data.set("receipt", file)
    data.set("entry", current.entry)
    void readFinanceReceiptEntry(data).then((item) => {
      if (stopped) return
      if ("error" in item) {
        setEntryError(item.error)
        setIndex((value) => value + 1)
        return
      }
      setEntryError("")
      setEntries((list) => list.map((row, place) => (place === index ? item : row)))
    })
    return () => {
      stopped = true
    }
  }, [current, file, index, uploadName, zipUploadId])
  useEffect(() => {
    void setFinanceUploadHoldIndex(scope, index)
  }, [index, scope])
  useEffect(() => {
    if (zipUploadId || !file || file.name.toLowerCase().endsWith(".zip")) {
      setLocalHref("")
      return
    }
    const href = URL.createObjectURL(file)
    setLocalHref(href)
    return () => URL.revokeObjectURL(href)
  }, [file, zipUploadId])
  const currentDuplicate = !current || current.pending ? null : queueDuplicate(current, rows, scope)
  const alreadyMatched = Boolean(currentDuplicate && receiptMatchClosed(currentDuplicate.id, auszug))
  useEffect(() => {
    if (!alreadyMatched) return
    setIndex((value) => value + 1)
  }, [alreadyMatched, current?.entry])
  if (!current) return null
  const currentHref = zipUploadId ? receiptDraftHref(zipUploadId, current.entry) : localHref
  const nextHref = queue.next && zipUploadId ? receiptDraftHref(zipUploadId, queue.next.entry) : ""
  const showSkip = receiptQueueShowsSkip(Boolean(currentDuplicate), 0)
  const preview = (
    <div data-receipt-queue-preview="" className="flex flex-col gap-3">
      {currentHref ? (
        <div className="flex flex-col gap-1">
          <p className="text-sm font-medium">Этот чек</p>
          <div className="relative">
            <FinancePreview href={currentHref} name={current.fileName} label={current.fileName} size="large" />
            {showSkip ? (
              <button
                type="button"
                data-receipt-skip-duplicate=""
                aria-label="Пропустить этот чек"
                title="Пропустить этот чек"
                className="absolute right-2 top-2 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-white text-xl leading-none text-foreground shadow-md ring-1 ring-foreground/20"
                onClick={skipDuplicate}
              >
                ×
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
      {queue.next ? (
        <div className="flex flex-col gap-1">
          <p className="text-sm font-medium">Следующий: {queue.next.fileName}</p>
          {nextHref ? <FinancePreview href={nextHref} name={queue.next.fileName} label={queue.next.fileName} /> : null}
        </div>
      ) : queue.last && entries.length > 1 ? (
        <p className="text-sm text-muted-foreground">Это последний чек в очереди.</p>
      ) : null}
    </div>
  )
  if (alreadyMatched) {
    return (
      <div className="flex flex-col gap-2">
        {read.skippedMatched ? <p className="text-sm text-muted-foreground">Пропущено {read.skippedMatched}: уже загружены и совпали с проводкой.</p> : null}
        <p className="text-sm text-muted-foreground">Этот чек уже загружен и совпал с проводкой. Пропускаю…</p>
      </div>
    )
  }
  if (current.pending) {
    return (
      <div className="flex flex-col gap-2">
        {entries.length > 1 ? <p className="text-sm text-muted-foreground">В архиве {entries.length} чеков. Читаю {index + 1} из {entries.length}: {current.fileName}</p> : null}
        {preview}
        <p className="text-sm text-muted-foreground">Читаю этот чек…</p>
        {entryError ? <p className="text-sm text-destructive">{entryError}</p> : null}
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-2">
      {entries.length > 1 ? <p className="text-sm text-muted-foreground">В архиве {entries.length} чеков. Чек {index + 1} из {entries.length}: {current.fileName}</p> : null}
      {read.skippedMatched ? <p className="text-sm text-muted-foreground">Пропущено {read.skippedMatched}: уже загружены и совпали с проводкой.</p> : null}
      {preview}
      {entryError ? <p className="text-sm text-destructive">{entryError}</p> : null}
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
  const [vatRate, setVatRate] = useState(String(receiptVat(1, guessed || "other").rate))
  const [amount, setAmount] = useState(read.amount == null ? "" : String(read.amount))
  const sellerName = read.seller || ""
  const [seller, setSeller] = useState(sellerName)
  const record = receiptRecordDate(read.date, uploadDay())
  const gross = Math.round(Number(amount.replace(",", ".")) * 100) / 100
  const split = bakerySplitDisplay([
    ...(read.broetliAmount != null ? [{ category: "broetli", gross: read.broetliAmount }] : []),
    ...(read.printenAmount != null ? [{ category: "printen", gross: read.printenAmount }] : []),
  ])
  if (read.amazonSettlement) {
    return <AmazonSettlementConfirm read={read} action={action} saving={saving} scope={scope} />
  }
  if (amazonCsvRead(read)) {
    return (
      <form action={action} className="flex flex-col gap-3">
        <input type="hidden" name="entry" value={read.entry} />
        <input type="hidden" name="invoiceNumber" value={read.invoiceNumber} />
        <input type="hidden" name="category" value={read.category ?? "gebuehr"} />
        <input type="hidden" name="amount" value={read.amount ?? ""} />
        <input type="hidden" name="seller" value={read.seller} />
        <input type="hidden" name="date" value={read.date ?? ""} />
        <input type="hidden" name="dateRecognized" value="1" />
        <p className="text-sm">{read.note}</p>
        <div>
          <Button type="submit" disabled={saving}>
            {saving ? "Записываю…" : "Записать строки CSV"}
          </Button>
        </div>
      </form>
    )
  }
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
      {read.unclear ? (
        <p className="rounded-md bg-red-600 px-3 py-2 text-sm font-semibold text-white" data-receipt-unclear="">
          {RECEIPT_UNCLEAR_NOTE}
        </p>
      ) : null}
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
            onChange={(event) => {
              const next = event.target.value as ReceiptCategory | ""
              setCategory(next)
              if (next) setVatRate(String(receiptVat(1, next).rate))
            }}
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
          НДС
          <select
            name="vatRate"
            required
            value={vatRate}
            onChange={(event) => setVatRate(event.target.value)}
            className="h-10 rounded-lg border bg-background px-2"
          >
            <option value="0">0%</option>
            <option value="7">7%</option>
            <option value="19">19%</option>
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

function receiptShownInScope(
  row: { category: string; column?: string },
  scope: keyof typeof SCOPE_CATEGORIES,
  allowed: readonly string[],
) {
  if (row.column) return row.column === scope && row.category !== "amazon_sale"
  return allowed.includes(row.category)
}

function AmazonSettlementConfirm({
  read,
  action,
  saving,
  scope,
}: {
  read: Extract<ReceiptReadState, { ok: true }>["entries"][number]
  action: (formData: FormData) => void
  saving: boolean
  scope: keyof typeof SCOPE_CATEGORIES
}) {
  const [column, setColumn] = useState(read.amazonColumn || scope)
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="entry" value={read.entry} />
      <p className="text-sm">{read.note}</p>
      <label className="flex flex-col gap-1 text-sm">
        Колонка
        <select
          name="amazonColumn"
          value={column}
          onChange={(event) => setColumn(event.target.value as keyof typeof SCOPE_CATEGORIES)}
          className="h-10 rounded-lg border bg-background px-2 text-sm"
        >
          <option value="lieferung">Brötli</option>
          <option value="garten">Gartenarbeit</option>
          <option value="printen">Brötli Printen</option>
        </select>
      </label>
      <div>
        <Button type="submit" disabled={saving}>
          {saving ? "Записываю…" : "Записать отчёт Amazon"}
        </Button>
      </div>
    </form>
  )
}
