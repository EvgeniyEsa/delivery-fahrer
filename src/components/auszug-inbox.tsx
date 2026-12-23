"use client"

import { useActionState, useState, useTransition } from "react"
import { useRouter } from "next/navigation"

import {
  confirmFinanceAuszug,
  deleteFinanceAuszugFile,
  deleteFinanceAuszugYear,
  readFinanceAuszug,
  setFinanceAuszugInvestment,
  setFinanceAuszugPrivate,
  type AuszugReadState,
  type AuszugUploadState,
} from "@/app/(dashboard)/finance/actions"
import { FinancePreview } from "@/components/finance-preview"
import { Button } from "@/components/ui/button"
import { bankFitsColumn, FINANCE_BANKS, lineColumn, type FinanceColumn } from "@/lib/finance-bank"
import { auszugReplacementNote, type AuszugReplacement } from "@/lib/auszug-replace"
import { auszugMonthGroups, auszugMonthLabel } from "@/lib/finance-documents"
import { financeFileHref } from "@/lib/finance-preview"
import { AUSZUG_INVESTMENT_LABEL, AUSZUG_PRIVATE_LABEL, auszugAmountTone, auszugDisplayDate, auszugDocumentMark, type AuszugLineMatch } from "@/lib/finance-auszug"
import { formatPrice } from "@/lib/product-types"

export type AuszugFileView = {
  id: string
  fileName: string
  months: string[]
}

export function AuszugInbox({
  year,
  lines,
  files = [],
  replacements = [],
  part = "all",
  column = "lieferung",
}: {
  year: number
  lines: AuszugLineMatch[]
  files?: AuszugFileView[]
  replacements?: AuszugReplacement[]
  part?: "all" | "upload" | "table"
  column?: FinanceColumn
}) {
  const visible = lines
    .filter((line) => line.date.startsWith(`${year}-`) && lineColumn(line) === column)
    .sort((left, right) => right.date.localeCompare(left.date) || left.id.localeCompare(right.id))
  const shown = files
    .filter((file) => file.months.length === 0 || file.months.some((month) => month.startsWith(`${year}-`)))
    .sort((left, right) => (left.months[0] ?? "").localeCompare(right.months[0] ?? "") || left.fileName.localeCompare(right.fileName))
  const notes = replacements.filter((row) => row.column === column && row.months.some((month) => month.startsWith(`${year}-`)))
  const matched = visible.filter((line) => line.status === "matched").length
  if (part === "table") {
    if (visible.length === 0) return null
    return (
      <section className="flex h-full min-w-0 max-w-full flex-col gap-4 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <h2 className="font-medium">Auszug</h2>
        <AuszugMonths year={year} lines={visible} files={shown} replacements={notes} privateMarks={column === "garten"} showPreview />
      </section>
    )
  }

  return (
    <section className="flex h-full min-w-0 max-w-full flex-col gap-4 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
      <AuszugUpload year={year} count={visible.length} matched={matched} files={shown} replacements={notes} column={column} />
      {visible.length === 0 ? (
        <p className="text-sm text-muted-foreground">За {year} год выписка ещё не загружена.</p>
      ) : part === "upload" ? null : (
        <AuszugMonths year={year} lines={visible} files={shown} replacements={notes} privateMarks={column === "garten"} showPreview />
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
  const [read, readAction, reading] = useActionState(readFinanceAuszug, null)
  const [saved, saveAction, saving] = useActionState(async (previous: AuszugUploadState, formData: FormData) => {
    const result = await confirmFinanceAuszug(previous, formData)
    if (result?.ok) router.refresh()
    return result
  }, null)
  const wrongBank = read?.ok === true && read.bank != null && !bankFitsColumn(read.bank, column)
  return (
    <>
      <h2 className="font-medium">Auszug</h2>
      <form action={readAction} className="flex flex-wrap items-end gap-3">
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
        <Button type="submit" className="h-10" disabled={reading}>
          {reading ? "Читаю…" : "Загрузить Auszug"}
        </Button>
      </form>
      <AuszugRead read={read} />
      {read?.ok && filesPicked.length > 0 && wrongBank ? (
        <p className="text-sm text-destructive">Этот файл не для этой колонки.</p>
      ) : null}
      {read?.ok && filesPicked.length > 0 && !wrongBank ? (
        <form
          action={(formData) => {
            for (const picked of filesPicked) formData.append("auszug", picked)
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
  lines,
  files,
  replacements = [],
  privateMarks = false,
  showPreview = false,
  showTable = true,
}: {
  year: number
  lines: AuszugLineMatch[]
  files: AuszugFileView[]
  replacements?: AuszugReplacement[]
  privateMarks?: boolean
  showPreview?: boolean
  showTable?: boolean
}) {
  const groups = auszugMonthGroups(lines)
  const months = [...new Set([...groups.map((group) => group.month), ...files.flatMap((file) => file.months)])]
    .filter((month) => month.startsWith(`${year}-`))
    .sort()
  if (months.length === 0) return null
  return (
    <div className="flex flex-col gap-4">
      {showPreview
        ? files.map((file) => (
            <div key={file.id} className="flex flex-col items-start gap-1">
              <FinancePreview href={financeFileHref("auszug", file.id)} name={file.fileName} label={file.months.map(auszugMonthLabel).join(", ") || `Auszug ${year}`} size="small" />
              <p className="break-words text-xs text-muted-foreground">{file.fileName}</p>
              <DeleteAuszugFile id={file.id} name={file.fileName} />
              {replacements
                .filter((row) => row.replacedBy === file.fileName && row.months.some((month) => file.months.includes(month)))
                .map((row) => (
                  <p key={`${row.previousId}-${row.replacedAt}`} className="break-words text-xs text-foreground">
                    {auszugReplacementNote(row)}
                  </p>
                ))}
            </div>
          ))
        : null}
      {months.map((month) => {
        const monthLines = groups.find((group) => group.month === month)?.lines ?? []
        return (
          <section key={month} data-auszug-month={month} className="flex flex-col gap-2">
            <h3 className="text-sm font-medium">{auszugMonthLabel(month)}</h3>
            {showTable && monthLines.length > 0 ? (
              <AuszugTable lines={monthLines} privateMarks={privateMarks} />
            ) : null}
          </section>
        )
      })}
    </div>
  )
}

function AuszugTable({
  lines,
  privateMarks = false,
}: {
  lines: AuszugLineMatch[]
  privateMarks?: boolean
}) {
  return (
    <div className="overflow-x-auto">
      <table className="summary-zebra w-full text-left text-sm">
        <thead className="text-muted-foreground">
          <tr>
            <th className="py-2 pr-3 font-medium">Дата</th>
            <th className="py-2 pr-3 font-medium">Кто</th>
            <th className="py-2 pr-3 text-right font-medium">Сумма</th>
            <th className="py-2 pr-3 text-center font-medium">Чек</th>
            <th className="py-2 font-medium">{AUSZUG_INVESTMENT_LABEL}</th>
            {privateMarks ? <th className="py-2 font-medium">{AUSZUG_PRIVATE_LABEL}</th> : null}
          </tr>
        </thead>
        <tbody>
          {lines.map((line) => (
            <tr key={line.id} data-auszug-line={line.id} className={line.private || line.investment ? "border-t italic text-muted-foreground" : "border-t"}>
              <td className="py-2 pr-3 whitespace-nowrap">{auszugDisplayDate(line.date)}</td>
              <td className="py-2 pr-3 break-words">
                <div>{line.counterparty || "—"}</div>
                {line.reference ? <div className="text-xs text-muted-foreground" data-auszug-reference="">{line.reference}</div> : null}
              </td>
              <td className={`py-2 pr-3 text-right tabular-nums ${auszugAmountTone(line.signed)}`}>{formatPrice(line.signed)}</td>
              <td className="py-2 pr-3 text-center text-green-700" data-auszug-document={line.status} title={line.status === "matched" ? line.note : undefined}>
                {auszugDocumentMark(line.status)}
              </td>
              <td className="py-2">
                {line.signed > 0 ? <InvestmentToggle id={line.id} marked={line.investment === true} /> : null}
              </td>
              {privateMarks ? (
                <td className="py-2">
                  <PrivateToggle id={line.id} marked={line.private === true} />
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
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

function InvestmentToggle({ id, marked }: { id: string; marked: boolean }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  return (
    <button
      type="button"
      disabled={pending}
      aria-pressed={marked}
      className={marked ? "rounded-md px-2 py-1 text-xs ring-1 ring-foreground/20" : "rounded-md px-2 py-1 text-xs text-muted-foreground ring-1 ring-foreground/10"}
      onClick={() => {
        start(async () => {
          await setFinanceAuszugInvestment(id, !marked)
          router.refresh()
        })
      }}
    >
      {AUSZUG_INVESTMENT_LABEL}
    </button>
  )
}

function PrivateToggle({ id, marked }: { id: string; marked: boolean }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  return (
    <button
      type="button"
      disabled={pending}
      aria-pressed={marked}
      className={marked ? "rounded-md px-2 py-1 text-xs ring-1 ring-foreground/20" : "rounded-md px-2 py-1 text-xs text-muted-foreground ring-1 ring-foreground/10"}
      onClick={() => {
        start(async () => {
          await setFinanceAuszugPrivate(id, !marked)
          router.refresh()
        })
      }}
    >
      {AUSZUG_PRIVATE_LABEL}
    </button>
  )
}

const BANK_MARK = {
  commerzbank: "/finance/commerzbank.svg",
  paypal: "/finance/paypal.svg",
  first: "/finance/first-bank.svg",
  revolut: "/finance/revolut.svg",
} as const

function BankMark({ column }: { column: FinanceColumn }) {
  const bank = column === "garten" ? "first" : column === "printen" ? "revolut" : "commerzbank"
  const name = FINANCE_BANKS[bank].label
  return (
    <span className="flex items-center gap-1">
      <img
        data-bank-mark={bank}
        src={BANK_MARK[bank]}
        alt={name}
        className="h-10 w-10 shrink-0 object-contain"
      />
      {column === "lieferung" ? (
        <img
          data-bank-mark="paypal"
          src={BANK_MARK.paypal}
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
