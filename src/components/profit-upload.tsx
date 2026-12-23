"use client"

import { useActionState } from "react"

import { uploadProfitInvoice, uploadProfitReceipt, uploadProfitStatement } from "@/app/(dashboard)/profit/actions"
import { Button } from "@/components/ui/button"

function Result({ state }: { state: { ok?: boolean; error?: string; warning?: string } | null }) {
  if (!state) return null
  if (state.warning) return <p className="text-sm text-amber-800">{state.warning}</p>
  if (state.error) return <p className="text-sm text-red-700">{state.error}</p>
  if (state.ok) return <p className="text-sm text-green-700">Документ сохранён.</p>
  return null
}

export function ProfitUpload() {
  const [invoice, invoiceAction, invoicePending] = useActionState(uploadProfitInvoice, null)
  const [receipt, receiptAction, receiptPending] = useActionState(uploadProfitReceipt, null)
  const [statement, statementAction, statementPending] = useActionState(uploadProfitStatement, null)

  return (
    <section className="grid gap-4 md:grid-cols-3">
      <form action={invoiceAction} className="flex flex-col gap-2 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <h2 className="text-base font-medium">Накладная Heidbüchel</h2>
        <input name="invoice" type="file" accept="application/pdf,image/*" required />
        <Button type="submit" disabled={invoicePending}>Загрузить накладную</Button>
        <Result state={invoice} />
      </form>
      <form action={receiptAction} className="flex flex-col gap-2 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <h2 className="text-base font-medium">Чек</h2>
        <select name="kind" className="rounded-md border px-2 py-1 text-sm" defaultValue="fuel-receipt">
          <option value="fuel-receipt">Бензин</option>
          <option value="expense-receipt">Прочий чек</option>
        </select>
        <input name="date" type="date" required className="rounded-md border px-2 py-1 text-sm" />
        <input name="amount" inputMode="decimal" placeholder="Сумма" required className="rounded-md border px-2 py-1 text-sm" />
        <input name="number" placeholder="Номер" className="rounded-md border px-2 py-1 text-sm" />
        <input name="counterparty" placeholder="Контрагент" className="rounded-md border px-2 py-1 text-sm" />
        <input name="receipt" type="file" accept="application/pdf,image/*" required />
        <Button type="submit" disabled={receiptPending}>Загрузить чек</Button>
        <Result state={receipt} />
      </form>
      <form action={statementAction} className="flex flex-col gap-2 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <h2 className="text-base font-medium">Выписка банка</h2>
        <p className="text-sm text-muted-foreground">Строки: дата;сумма;контрагент;назначение. Списание с минусом.</p>
        <input name="bank" placeholder="Банк" className="rounded-md border px-2 py-1 text-sm" />
        <input name="periodFrom" type="date" required className="rounded-md border px-2 py-1 text-sm" />
        <input name="periodTo" type="date" required className="rounded-md border px-2 py-1 text-sm" />
        <input name="statement" type="file" accept=".csv,.txt,text/plain" required />
        <Button type="submit" disabled={statementPending}>Загрузить выписку</Button>
        <Result state={statement} />
      </form>
    </section>
  )
}
