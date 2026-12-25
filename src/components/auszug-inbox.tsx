"use client"

import { useActionState, useRef, useState, useTransition } from "react"
import { useRouter } from "next/navigation"

import {
  attachFinanceAuszugReceipt,
  beginFinanceZipUploadAction,
  confirmFinanceAuszug,
  deleteFinanceAuszugFile,
  deleteFinanceAuszugYear,
  readFinanceAuszug,
  writeFinanceZipChunkAction,
  type AuszugReadState,
  type AuszugUploadState,
} from "@/app/(dashboard)/finance/actions"
import { financeZipNeedsChunks, sendFinanceZipChunks } from "@/lib/finance-zip-chunks"
import { AuszugCategorySelect } from "@/components/auszug-category-select"
import { FinancePreview } from "@/components/finance-preview"
import { Button } from "@/components/ui/button"
import { auszugBankTone, auszugMovedBankLabel, auszugShownBankKey, auszugShownBankLabel, bankFitsColumn, FINANCE_BANK_MARK, FINANCE_BANKS, lineColumn, type FinanceColumn } from "@/lib/finance-bank"
import { auszugReplacementNote, type AuszugReplacement } from "@/lib/auszug-replace"
import { auszugMonthGroups, auszugMonthLabel } from "@/lib/finance-documents"
import { financeDateInPeriod } from "@/lib/finance-quarter"
import { financeFileHref } from "@/lib/finance-preview"
import { auszugAmountTone, auszugCardFeeSplit, auszugCategory, auszugDisplayDate, auszugDocumentMark, auszugKfzInsurance, auszugLineMatchesAmount, auszugShownPurpose, type AuszugLineMatch } from "@/lib/finance-auszug"
import { formatPrice } from "@/lib/product-types"

export type AuszugFileView = {
  id: string
  fileName: string
  months: string[]
}

export function AuszugInbox({
  year,
  period,
  lines,
  files = [],
  replacements = [],
  part = "all",
  column = "lieferung",
  documents = {},
}: {
  year: number
  period?: { from: string; to: string }
  lines: AuszugLineMatch[]
  files?: AuszugFileView[]
  replacements?: AuszugReplacement[]
  part?: "all" | "upload" | "table"
  column?: FinanceColumn
  documents?: Record<string, string>
}) {
  const span = period ?? { from: `${year}-01-01`, to: `${year}-12-31` }
  const visible = lines
    .filter((line) => financeDateInPeriod(line.date, span) && lineColumn(line) === column)
    .sort((left, right) => right.date.localeCompare(left.date) || left.id.localeCompare(right.id))
  const shown = files
    .filter((file) => file.months.length === 0 || file.months.some((month) => financeDateInPeriod(`${month}-01`, span)))
    .sort((left, right) => (left.months[0] ?? "").localeCompare(right.months[0] ?? "") || left.fileName.localeCompare(right.fileName))
  const notes = replacements.filter((row) => row.column === column && row.months.some((month) => financeDateInPeriod(`${month}-01`, span)))
  const matched = visible.filter((line) => line.status === "matched").length
  const [amountQuery, setAmountQuery] = useState("")
  const found = visible.filter((line) => auszugLineMatchesAmount(line, amountQuery))
  if (part === "table") {
    if (visible.length === 0) return null
    return (
      <section data-auszug-list={column} className="flex h-full min-w-0 max-w-full flex-col gap-4 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <h2 className="font-medium">Auszug</h2>
        <AuszugMonths year={year} period={span} lines={found} files={shown} replacements={notes} privateMarks={column === "garten"} column={column} documents={documents} amountQuery={amountQuery} onAmountQuery={setAmountQuery} />
        {amountQuery.trim() && found.length === 0 ? <p className="text-sm text-muted-foreground">Проводки с такой суммой нет.</p> : null}
      </section>
    )
  }

  return (
    <section className="flex h-full min-w-0 max-w-full flex-col gap-4 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
      <AuszugUpload year={year} count={visible.length} matched={matched} files={shown} replacements={notes} column={column} />
      {visible.length === 0 ? (
        <p className="text-sm text-muted-foreground">За {year} год выписка ещё не загружена.</p>
      ) : part === "upload" ? null : (
        <>
          <AuszugMonths year={year} period={span} lines={found} files={shown} replacements={notes} privateMarks={column === "garten"} column={column} documents={documents} amountQuery={amountQuery} onAmountQuery={setAmountQuery} />
          {amountQuery.trim() && found.length === 0 ? <p className="text-sm text-muted-foreground">Проводки с такой суммой нет.</p> : null}
        </>
      )}
    </section>
  )
}

function AuszugUpload({
  year,
  count,
  matched,
  files,
  replacements,
  column,
}: {
  year: number
  count: number
  matched: number
  files: AuszugFileView[]
  replacements: AuszugReplacement[]
  column: FinanceColumn
}) {
  const router = useRouter()
  const [filesPicked, setFilesPicked] = useState<File[]>([])
  const file = filesPicked[0] ?? null
  const [zipUploadId, setZipUploadId] = useState("")
  const [uploadError, setUploadError] = useState("")
  const [read, readAction, reading] = useActionState(readFinanceAuszug, null)
  const [readPending, startRead] = useTransition()
  const readBusy = reading || readPending
  const [saved, saveAction, saving] = useActionState(async (previous: AuszugUploadState, formData: FormData) => {
    const result = await confirmFinanceAuszug(previous, formData)
    if (result?.ok) router.refresh()
    return result
  }, null)
  const wrongBank = read?.ok === true && read.bank != null && !bankFitsColumn(read.bank, column)
  return (
    <>
      <h2 className="font-medium">Auszug</h2>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(event) => {
          event.preventDefault()
          if (filesPicked.length === 0) return
          setUploadError("")
          startRead(async () => {
            const data = new FormData()
            data.set("column", column)
            const only = filesPicked.length === 1 ? filesPicked[0] : null
            if (only && financeZipNeedsChunks(only)) {
              const uploaded = await sendFinanceZipChunks(
                only,
                beginFinanceZipUploadAction,
                async (id, index, chunk) => {
                  const part = new FormData()
                  part.set("id", id)
                  part.set("index", String(index))
                  part.set("chunk", chunk, `${only.name}.${index}`)
                  return writeFinanceZipChunkAction(part)
                },
              )
              if (!uploaded.ok) {
                setUploadError(uploaded.error)
                return
              }
              setZipUploadId(uploaded.id)
              data.set("zipUploadId", uploaded.id)
              data.set("auszugName", only.name)
            } else {
              setZipUploadId("")
              for (const picked of filesPicked) data.append("auszug", picked)
            }
            readAction(data)
          })
        }}
      >
        <BankMark column={column} />
        <label className="flex h-10 min-w-0 flex-1 cursor-pointer items-center rounded-lg border bg-background px-3 text-sm">
          <input
            name="auszug"
            type="file"
            accept=".csv,.txt,text/csv,text/plain,application/pdf,.pdf,application/zip,.zip"
            multiple
            required
            className="sr-only"
            onChange={(event) => setFilesPicked([...(event.target.files ?? [])])}
          />
          <span className="overflow-hidden whitespace-nowrap">{filesPicked.length > 1 ? `Выбрано файлов: ${filesPicked.length}` : file?.name || "Выбрать файл"}</span>
        </label>
        <Button type="submit" className="h-10" disabled={readBusy}>
          {readBusy ? "Читаю…" : "Загрузить Auszug"}
        </Button>
      </form>
      {uploadError ? <p className="text-sm text-destructive">{uploadError}</p> : null}
      <AuszugRead read={read} />
      {read?.ok && (filesPicked.length > 0 || zipUploadId) && wrongBank ? (
        <p className="text-sm text-destructive">Этот файл не для этой колонки.</p>
      ) : null}
      {read?.ok && (filesPicked.length > 0 || zipUploadId) && !wrongBank ? (
        <form
          action={(formData) => {
            if (zipUploadId) {
              formData.set("zipUploadId", zipUploadId)
              if (file) formData.set("auszugName", file.name)
            } else {
              for (const picked of filesPicked) formData.append("auszug", picked)
            }
            formData.set("column", column)
            saveAction(formData)
          }}
          className="flex flex-col gap-2"
        >
          <Button type="submit" className="h-10" disabled={saving}>
            {saving ? "Записываю…" : "Подтвердить"}
          </Button>
        </form>
      ) : null}
      <AuszugResult state={saved} />
      <AuszugMonths year={year} lines={[]} files={files} replacements={replacements} showPreview showTable={false} />
      {count > 0 ? (
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-sm text-muted-foreground">
            {year}: {count} проводок, с документом {matched}.
          </p>
          <DeleteAuszug year={year} column={column} />
        </div>
      ) : null}
    </>
  )
}

function AuszugMonths({
  year,
  period,
  lines,
  files,
  replacements = [],
  privateMarks = false,
  showPreview = false,
  showTable = true,
  column = "lieferung",
  documents = {},
  amountQuery = "",
  onAmountQuery,
}: {
  year: number
  period?: { from: string; to: string }
  lines: AuszugLineMatch[]
  files: AuszugFileView[]
  replacements?: AuszugReplacement[]
  privateMarks?: boolean
  showPreview?: boolean
  showTable?: boolean
  column?: FinanceColumn
  documents?: Record<string, string>
  amountQuery?: string
  onAmountQuery?: (value: string) => void
}) {
  const groups = auszugMonthGroups(lines)
  const months = [...new Set([...groups.map((group) => group.month), ...files.flatMap((file) => file.months)])]
    .filter((month) => financeDateInPeriod(`${month}-01`, period ?? { from: `${year}-01-01`, to: `${year}-12-31` }))
    .sort((left, right) => right.localeCompare(left))
  if (months.length === 0 && !(showPreview && files.length > 0)) return null
  return (
    <div className="flex flex-col gap-4">
      {showPreview && files.length > 0 ? (
        <div data-auszug-files="" className="flex min-w-0 max-w-full flex-row items-start gap-3 overflow-x-auto overflow-y-visible pb-1">
          {files.map((file) => (
            <div key={file.id} className="flex w-40 shrink-0 flex-col items-start gap-1">
              <FinancePreview href={financeFileHref("auszug", file.id)} name={file.fileName} label={file.months.map(auszugMonthLabel).join(", ") || `Auszug ${year}`} size="small" />
              <p className="w-full break-words text-xs text-muted-foreground">{file.fileName}</p>
              <DeleteAuszugFile id={file.id} name={file.fileName} />
              {replacements
                .filter((row) => row.replacedBy === file.fileName && row.months.some((month) => file.months.includes(month)))
                .map((row) => (
                  <p key={`${row.previousId}-${row.replacedAt}`} className="break-words text-xs text-foreground">
                    {auszugReplacementNote(row)}
                  </p>
                ))}
            </div>
          ))}
        </div>
      ) : null}
      {showTable
        ? months.map((month) => {
            const monthLines = groups.find((group) => group.month === month)?.lines ?? []
            return (
              <section key={month} data-auszug-month={month} className="flex flex-col gap-2">
                <h3 className="text-sm font-medium">{auszugMonthLabel(month)}</h3>
                {monthLines.length > 0 ? <AuszugTable lines={monthLines} privateMarks={privateMarks} column={column} documents={documents} amountQuery={amountQuery} onAmountQuery={onAmountQuery} /> : null}
              </section>
            )
          })
        : null}
    </div>
  )
}

function AuszugTable({
  lines,
  privateMarks = false,
  column = "lieferung",
  documents = {},
  amountQuery = "",
  onAmountQuery,
}: {
  lines: AuszugLineMatch[]
  privateMarks?: boolean
  column?: FinanceColumn
  documents?: Record<string, string>
  amountQuery?: string
  onAmountQuery?: (value: string) => void
}) {
  return (
    <div className="min-w-0 max-w-full overflow-x-auto">
      <table className="summary-zebra w-full max-w-full border-separate border-spacing-x-0 border-spacing-y-px bg-white text-left text-sm">
        <thead className="text-muted-foreground">
          <tr>
            <th className="sticky left-0 z-10 bg-card py-2 pr-3 font-medium">Дата</th>
            <th className="py-2 pr-3 font-medium">Банк</th>
            <th className="py-2 pr-3 font-medium">Назначение</th>
            <th className="py-2 pr-3 text-right font-medium">
              {onAmountQuery ? (
                <input
                  data-auszug-amount-search=""
                  value={amountQuery}
                  onChange={(event) => onAmountQuery(event.target.value)}
                  placeholder="Поиск по сумме"
                  aria-label="Поиск по сумме"
                  inputMode="decimal"
                  className="mb-1 h-8 w-full rounded-md border bg-background px-2 text-right text-xs font-normal text-foreground"
                />
              ) : null}
              <span>Сумма</span>
            </th>
            <th className="py-2 pr-3 font-medium">Категория</th>
            <th className="py-2 pr-3 text-right font-medium">Чек</th>
            <th className="sticky right-0 z-10 bg-card py-2 text-right font-medium"><span className="sr-only">Скрепка</span></th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line) => (
            <AuszugRow key={line.id} line={line} column={column} documents={documents} />
          ))}
        </tbody>
      </table>
    </div>
  )
}

function AuszugRow({ line, column, documents }: { line: AuszugLineMatch; column: FinanceColumn; documents: Record<string, string> }) {
  const [matched, setMatched] = useState(line.status === "matched")
  const movedBank = line.bankLabel ? "" : auszugMovedBankLabel(line, column)
  const receiptName = documents[line.receiptId] || documents[line.receiptId.split(":")[0] ?? ""] || ""
  const cardFee = auszugCardFeeSplit(line)
  return (
    <tr key={line.id} data-auszug-line={line.id} data-auszug-bank={auszugBankTone(line)} className={auszugCategory(line) ? "italic" : undefined}>
      <td className="sticky left-0 z-10 bg-inherit py-2 pr-3 whitespace-nowrap align-top">
        <div>{auszugDisplayDate(line.date)}</div>
      </td>
      <td className="py-2 pr-3 align-top whitespace-nowrap">
        <AuszugBankCell line={line} column={column} moved={Boolean(movedBank)} />
      </td>
      <td className="w-full max-w-0 py-2 pr-3 align-top break-words" data-auszug-purpose="">
        <div>{auszugShownPurpose(line)}</div>
        {line.reference ? <div className="text-xs text-muted-foreground" data-auszug-reference="">{line.reference}</div> : null}
      </td>
      <td className={`whitespace-nowrap py-2 pr-3 text-right align-top tabular-nums ${auszugAmountTone(line.signed)}`} data-auszug-amount="">
        {cardFee ? (
          <>
            <div data-auszug-card-payment="">{formatPrice(-cardFee.payment)}</div>
            <div className="text-xs" data-auszug-card-fee="">комиссия {formatPrice(-cardFee.fee)}</div>
            <div className="text-xs text-muted-foreground">{formatPrice(line.signed)}</div>
          </>
        ) : (
          formatPrice(line.signed)
        )}
      </td>
      <td className="min-w-40 whitespace-nowrap py-2 pr-3 align-top" data-auszug-category-cell="">
        <AuszugCategorySelect id={line.id} line={line} help />
        {auszugKfzInsurance(line) ? <div className="text-xs text-muted-foreground" data-auszug-vat="0">НДС 0</div> : null}
      </td>
      <td className="whitespace-nowrap py-2 pr-3 text-right align-top text-green-700" data-auszug-document={matched ? "matched" : line.status} title={matched ? line.note || "Совпадает" : undefined}>
        {matched && line.receiptId ? (
          <FinancePreview
            href={financeFileHref("receipt", line.receiptId)}
            name={receiptName || `${line.receiptId}.pdf`}
            label={line.note || "Чек"}
            trigger="check"
          />
        ) : matched ? "✓" : auszugDocumentMark(line.status)}
      </td>
      <td className="sticky right-0 z-10 bg-inherit py-2 align-top text-right">
        <AuszugPaperclip lineId={line.id} column={column} onMatched={() => setMatched(true)} />
      </td>
    </tr>
  )
}

function AuszugPaperclip({ lineId, column, onMatched }: { lineId: string; column: FinanceColumn; onMatched: () => void }) {
  const router = useRouter()
  const input = useRef<HTMLInputElement>(null)
  const [pending, start] = useTransition()
  const [error, setError] = useState("")
  return (
    <div className="flex flex-col items-end gap-1">
      <input
        ref={input}
        type="file"
        accept="application/pdf,.pdf,image/jpeg,.jpg,.jpeg,image/png,.png,text/plain,.txt,application/xml,.xml,text/xml"
        className="sr-only"
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ""
          if (!file) return
          const data = new FormData()
          data.set("receipt", file)
          setError("")
          start(async () => {
            const saved = await attachFinanceAuszugReceipt(lineId, data)
            if (!saved.ok) {
              setError(saved.error)
              return
            }
            onMatched()
            router.refresh()
          })
        }}
      />
      <button
        type="button"
        data-auszug-paperclip=""
        data-auszug-column={column}
        disabled={pending}
        aria-label="Загрузить документ"
        title="Загрузить документ"
        className="inline-flex h-8 w-8 items-center justify-center text-base leading-none"
        onClick={() => input.current?.click()}
      >
        {pending ? "…" : "📎"}
      </button>
      {error ? <p className="max-w-36 text-right text-xs whitespace-normal break-words text-destructive">{error}</p> : null}
    </div>
  )
}

function DeleteAuszugFile({ id, name }: { id: string; name: string }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  return (
    <button
      type="button"
      disabled={pending}
      className="text-xs text-destructive underline-offset-2 hover:underline"
      onClick={() => {
        if (!window.confirm(`Удалить выписку ${name}?`)) return
        start(async () => {
          await deleteFinanceAuszugFile(id)
          router.refresh()
        })
      }}
    >
      Удалить выписку
    </button>
  )
}

function DeleteAuszug({ year, column }: { year: number; column: FinanceColumn }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  return (
    <button
      type="button"
      disabled={pending}
      className="text-xs text-destructive underline-offset-2 hover:underline"
      onClick={() => {
        if (!window.confirm(`Удалить выписку за ${year} год?`)) return
        start(async () => {
          await deleteFinanceAuszugYear(year, column)
          router.refresh()
        })
      }}
    >
      Удалить выписку
    </button>
  )
}

function AuszugBankCell({ line, column, moved }: { line: AuszugLineMatch; column: FinanceColumn; moved: boolean }) {
  const label = auszugShownBankLabel(line, column)
  const bank = auszugShownBankKey(line, column)
  return (
    <div data-auszug-source-bank={moved ? "" : undefined}>
      {bank ? (
        <img
          data-bank-mark={bank}
          data-auszug-bank-logo=""
          src={FINANCE_BANK_MARK[bank]}
          alt={auszugShownBankLabel(line, column)}
          title={label}
          className="h-7 w-7 object-contain"
        />
      ) : (
        label
      )}
    </div>
  )
}

function BankMark({ column }: { column: FinanceColumn }) {
  const bank = column === "garten" ? "first" : column === "printen" ? "revolut" : "commerzbank"
  const name = FINANCE_BANKS[bank].label
  return (
    <span className="flex items-center gap-1">
      <img
        data-bank-mark={bank}
        src={FINANCE_BANK_MARK[bank]}
        alt={name}
        className="h-10 w-10 shrink-0 object-contain"
      />
      {column === "lieferung" ? (
        <img
          data-bank-mark="paypal"
          src={FINANCE_BANK_MARK.paypal}
          alt={FINANCE_BANKS.paypal.label}
          className="h-10 w-10 shrink-0 object-contain"
        />
      ) : null}
    </span>
  )
}

function AuszugRead({ read }: { read: AuszugReadState }) {
  if (!read || read.ok) return null
  return <p className="text-sm text-destructive">{read.error}</p>
}

function AuszugResult({ state }: { state: AuszugUploadState }) {
  if (!state) return null
  if (!state.ok) return <p className="text-sm text-destructive">{state.error}</p>
  return (
    <div className="flex flex-col gap-1">
      <p className="text-sm text-green-700">Проводок записано: {state.added}.</p>
      {(state.replaced ?? []).map((row) => (
        <p key={`${row.previousName}-${row.replacedAt}`} className="text-sm text-foreground">
          {auszugReplacementNote(row)}
        </p>
      ))}
    </div>
  )
}
