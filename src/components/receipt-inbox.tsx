"use client"

import { useActionState, useState } from "react"

import {
  readFinanceReceipt,
  saveFinanceReceipt,
  type ReceiptReadState,
  type ReceiptSaveState,
} from "@/app/(dashboard)/finance/actions"
import { Button } from "@/components/ui/button"
import { RECEIPT_CATEGORIES, RECEIPT_LABELS, receiptCheck, receiptRecordDate, sortReceipts, uploadDay, type ReceiptCategory, type ReceiptRow } from "@/lib/receipt-sort"
import { formatPrice } from "@/lib/product-types"

export function ReceiptInbox({
  year,
  datev,
  datevKnown,
  rows,
}: {
  year: number
  datev: number
  datevKnown: boolean
  rows: ReceiptRow[]
}) {
  const [read, readAction, reading] = useActionState(readFinanceReceipt, null)
  const [file, setFile] = useState<File | null>(null)
  const [saved, saveAction, saving] = useActionState(
    async (previous: ReceiptSaveState, formData: FormData) => {
      if (file) formData.set("receipt", file)
      return saveFinanceReceipt(previous, formData)
    },
    null,
  )
  const check = receiptCheck(datev, rows, year)
  const visible = sortReceipts(rows.filter((row) => row.date.startsWith(`${year}-`)))

  return (
    <section className="flex flex-col gap-4 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
      <div className="flex flex-col gap-1">
        <h2 className="font-medium">Чеки</h2>
        <p className="text-sm text-muted-foreground">
          Один файл: бензин, реклама, Printen или прочее. Категория предлагается по тексту чека. Запись начинается после подтверждения. Бензин, реклама и прочее сверяются со строкой 66 и не прибавляются к DATEV.
        </p>
      </div>
      <form action={readAction} className="flex flex-wrap items-end gap-3">
        <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm">
          Файл
          <input
            name="receipt"
            type="file"
            accept="application/pdf,.pdf,image/jpeg,.jpg,.jpeg,image/png,.png"
            required
            onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            className="h-10 rounded-lg border bg-background px-2 text-sm file:mr-3 file:border-0 file:bg-transparent file:text-sm"
          />
        </label>
        <Button type="submit" className="h-10" disabled={reading}>
          {reading ? "Читаю…" : "Прочитать"}
        </Button>
      </form>
      {read && !read.ok ? <p className="text-sm text-destructive">{read.error}</p> : null}
      {saved?.ok ? (
        <p className="text-sm text-green-700">
          {saved.added > 0 ? "Чек записан." : "Такой чек уже есть в книге."}
        </p>
      ) : null}
      {saved && !saved.ok ? <p className="text-sm text-destructive">{saved.error}</p> : null}
      {read?.ok ? <Confirm key={`${read.fileName}:${read.date ?? ""}:${read.amount ?? ""}:${read.category ?? ""}`} read={read} action={saveAction} saving={saving} /> : null}
      <div className="grid gap-2 text-sm sm:grid-cols-3">
        <p>DATEV, Kz 66: {datevKnown ? formatPrice(check.datev) : "в Auswertung нет строки Vorsteuer"}</p>
        <p>По загруженным чекам: {formatPrice(check.receipts)}</p>
        <p>Разница: {datevKnown ? formatPrice(check.gap) : "—"}</p>
      </div>
      {visible.length > 0 ? (
        <table className="summary-zebra w-full text-left text-sm">
          <thead className="text-muted-foreground">
            <tr>
              <th className="py-2 pr-3 font-medium">Дата</th>
              <th className="py-2 pr-3 font-medium">Кто</th>
              <th className="py-2 pr-3 font-medium">Категория</th>
              <th className="py-2 pr-3 text-right font-medium">Сумма</th>
              <th className="py-2 text-right font-medium">Налог</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((row) => (
              <tr key={row.id} className="border-t">
                <td className="py-2 pr-3">
                  {row.date}
                  {row.dateRecognized ? "" : " — дата не распознана"}
                </td>
                <td className="py-2 pr-3">{row.seller}</td>
                <td className="py-2 pr-3">{RECEIPT_LABELS[row.category]}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{formatPrice(row.gross)}</td>
                <td className="py-2 text-right tabular-nums">{row.counted ? formatPrice(row.vat) : "вне сверки"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="text-sm text-muted-foreground">За {year} год чеков в этой книге ещё нет.</p>
      )}
    </section>
  )
}

function Confirm({
  read,
  action,
  saving,
}: {
  read: Extract<ReceiptReadState, { ok: true }>
  action: (formData: FormData) => void
  saving: boolean
}) {
  const [category, setCategory] = useState<ReceiptCategory | "">(read.sure && read.category ? read.category : "")
  const record = receiptRecordDate(read.date, uploadDay())
  return (
    <form action={action} className="flex flex-col gap-3">
      <p className="text-sm">{read.note}</p>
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
            {RECEIPT_CATEGORIES.map((item) => (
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
            defaultValue={read.amount ?? ""}
            className="h-10 w-32 rounded-lg border bg-background px-2"
          />
        </label>
        <label className="flex min-w-40 flex-1 flex-col gap-1 text-sm">
          Продавец
          <input name="seller" defaultValue={read.seller} maxLength={80} className="h-10 rounded-lg border bg-background px-2" />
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
