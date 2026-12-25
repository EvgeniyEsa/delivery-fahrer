"use client"

import { useActionState, useState } from "react"

import { readPrintenInvoice, savePrintenExpense, savePrintenInvoice } from "@/app/(dashboard)/ledger/invoice-actions"
import { Button } from "@/components/ui/button"
import { LEDGER_PARTIES } from "@/lib/printen-ledger-types"
import { formatPrice } from "@/lib/product-types"

export function PrintenInvoiceImport() {
  const [read, readAction, reading] = useActionState(readPrintenInvoice, null)
  const [saved, saveAction, saving] = useActionState(savePrintenInvoice, null)
  const [invoiceFile, setInvoiceFile] = useState<File | null>(null)
  const [expenseSaved, saveExpense, savingExpense] = useActionState(
    async (previous: Awaited<ReturnType<typeof savePrintenExpense>>, formData: FormData) => {
      if (invoiceFile) formData.set("invoice", invoiceFile)
      return savePrintenExpense(previous, formData)
    },
    null,
  )
  const lines = read?.ok && read.document === "purchase" ? read.lines : []
  const needsDate = lines.some((line) => !line.date)
  const invoiceTotal = Math.round(lines.reduce((sum, line) => sum + line.amount, 0) * 100) / 100
  const invoicePieces = lines.reduce((sum, line) => sum + line.quantity, 0)
  const hasDiscount = lines.some((line) => line.discount != null)

  return (
    <section className="flex flex-col gap-4 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
      <div className="flex flex-col gap-1">
        <h2 className="font-medium">Накладная</h2>
        <p className="text-sm text-muted-foreground">
          PDF, фото JPEG, скриншот или CSV Amazon. Счёт читается и садится в расходы месяца по дате оплаты. Накладная пекарни садится в закупки. CSV транзакций пишет отдельную строку на каждую расходную операцию.
        </p>
      </div>
      <form action={readAction} className="flex flex-wrap items-end gap-3">
        <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm">
          Файл
          <input
            name="invoice"
            type="file"
            accept="application/pdf,.pdf,image/jpeg,.jpg,.jpeg,image/png,.png,text/csv,.csv"
            required
            onChange={(event) => setInvoiceFile(event.target.files?.[0] ?? null)}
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
          {saved.added > 0
            ? `Записано позиций: ${saved.added}.${saved.skipped > 0 ? ` Уже были: ${saved.skipped}.` : ""}`
            : "Эти позиции уже есть в учёте."}
        </p>
      ) : null}
      {saved && !saved.ok ? <p className="text-sm text-destructive">{saved.error}</p> : null}
      {expenseSaved?.ok ? (
        <p className="text-sm text-green-700">
          {expenseSaved.added > 1
            ? `Записано строк: ${expenseSaved.added}.`
            : expenseSaved.added > 0
              ? "Расход записан в месяц оплаты."
              : "Этот расход уже есть в учёте."}
        </p>
      ) : null}
      {expenseSaved && !expenseSaved.ok ? <p className="text-sm text-destructive">{expenseSaved.error}</p> : null}
      {read?.ok && read.document === "amazon-csv" ? (
        <form action={saveExpense} className="flex flex-col gap-3">
          <p className="text-sm">{read.note}</p>
          <div>
            <Button type="submit" disabled={savingExpense}>
              {savingExpense ? "Записываю…" : "Записать строки CSV"}
            </Button>
          </div>
        </form>
      ) : null}
      {read?.ok && read.document === "expense" ? (
        <form action={saveExpense} className="flex flex-col gap-3">
          <input type="hidden" name="date" value={read.expense.date} />
          <input type="hidden" name="party" value={read.expense.party} />
          <input type="hidden" name="item" value={read.expense.item} />
          <input type="hidden" name="amount" value={read.expense.amount} />
          <p className="text-sm">
            {read.expense.party}: {read.expense.item}. {formatPrice(read.expense.amount)}. {read.expense.note}
          </p>
          <div>
            <Button type="submit" disabled={savingExpense}>
              {savingExpense ? "Записываю…" : "Записать в расходы"}
            </Button>
          </div>
        </form>
      ) : null}
      {read?.ok && read.document === "purchase" ? (
        <form action={saveAction} className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-3">
            {read.party ? (
              <input type="hidden" name="party" value={read.party} />
            ) : (
              <label className="flex flex-col gap-1 text-sm">
                Пекарня
                <select name="party" required className="h-10 rounded-lg border bg-background px-2">
                  <option value="">Выберите</option>
                  {LEDGER_PARTIES.map((party) => (
                    <option key={party} value={party}>
                      {party}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {read.party ? <p className="self-end text-sm">Пекарня: {read.party}</p> : null}
            {needsDate ? (
              <label className="flex flex-col gap-1 text-sm">
                Дата
                <input name="fallbackDate" type="date" required className="h-10 rounded-lg border bg-background px-2" />
              </label>
            ) : (
              <input type="hidden" name="fallbackDate" value="" />
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-muted-foreground">
                <tr>
                  <th className="py-2 pr-3 font-medium">Дата</th>
                  <th className="py-2 pr-3 font-medium">Артикул</th>
                  <th className="py-2 pr-3 font-medium">Товар</th>
                  <th className="py-2 pr-3 text-right font-medium">Шт.</th>
                  <th className="py-2 pr-3 text-right font-medium">Цена</th>
                  {hasDiscount ? <th className="py-2 pr-3 text-right font-medium">Скидка</th> : null}
                  <th className="py-2 text-right font-medium">Сумма</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((line, index) => (
                  <tr key={`${line.article ?? ""}-${line.item}-${index}`} className="border-t">
                    <td className="py-2 pr-3 whitespace-nowrap">{line.date ?? "дата выше"}</td>
                    <td className="py-2 pr-3 tabular-nums">{line.article ?? "—"}</td>
                    <td className="py-2 pr-3">
                      {line.item}
                      <input type="hidden" name="lineDate" value={line.date ?? ""} />
                      <input type="hidden" name="item" value={line.item} />
                      <input type="hidden" name="quantity" value={line.quantity} />
                      <input type="hidden" name="unit" value={line.unit} />
                      <input type="hidden" name="amount" value={line.amount} />
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums">{line.quantity}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{formatPrice(line.unit)}</td>
                    {hasDiscount ? <td className="py-2 pr-3 text-right tabular-nums">{line.discount == null ? "—" : `${line.discount} %`}</td> : null}
                    <td className="py-2 text-right tabular-nums">{formatPrice(line.amount)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t font-medium">
                  <td className="py-2 pr-3" colSpan={3}>Итого</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{invoicePieces}</td>
                  <td className="py-2 pr-3" />
                  {hasDiscount ? <td className="py-2 pr-3" /> : null}
                  <td className="py-2 text-right tabular-nums">{formatPrice(invoiceTotal)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
          <p className="text-sm font-medium">Общая сумма {formatPrice(invoiceTotal)}</p>
          <div>
            <Button type="submit" disabled={saving}>
              {saving ? "Записываю…" : "Записать закупки"}
            </Button>
          </div>
        </form>
      ) : null}
    </section>
  )
}
