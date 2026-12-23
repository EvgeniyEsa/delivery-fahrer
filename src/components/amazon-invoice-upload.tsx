"use client"

import { useState, useTransition } from "react"

import { createAmazonInvoice, readAmazonInvoice } from "@/app/(dashboard)/invoices/actions"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { formatEuro, formatInvoiceDate, roundMoney, type Invoice } from "@/lib/invoice-math"

type Draft = {
  customerName: string
  customerLines: string[]
  lines: Array<{ name: string; quantity: number; amount: number }>
  issuedOn: string
  orderNumber: string
}

export function AmazonInvoiceUpload({
  segment,
  from,
  to,
  nextNumber,
  manualNumber = false,
  onCreated,
}: {
  segment: "b2c" | "b2b"
  from: string
  to: string
  nextNumber: string
  manualNumber?: boolean
  onCreated: (invoice: Invoice) => void
}) {
  const [pending, startTransition] = useTransition()
  const [draft, setDraft] = useState<Draft | null>(null)
  const [invoiceNumber, setInvoiceNumber] = useState("")
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")

  const lines = draft?.lines ?? []
  const total = roundMoney(lines.reduce((sum, line) => sum + line.amount, 0))
  const pieces = lines.reduce((sum, line) => sum + line.quantity, 0)

  function upload(formData: FormData) {
    setError("")
    setNotice("")
    startTransition(async () => {
      const result = await readAmazonInvoice(formData)
      if (!result.ok) {
        setDraft(null)
        setError(result.error)
        return
      }
      setDraft(result.draft)
    })
  }

  function create() {
    if (!draft) return
    const who = draft.orderNumber ? draft.customerName : "Amazon"
    const number = invoiceNumber.trim()
    if (manualNumber && !number) {
      setError("Укажите номер счёта.")
      return
    }
    if (!window.confirm(`Создать счёт для ${who}? Номер ${manualNumber ? number : nextNumber} присвоится только сейчас.`)) return
    setError("")
    setNotice("")
    startTransition(async () => {
      const result = await createAmazonInvoice({
        from,
        to,
        segment,
        lines: draft.lines,
        customerName: draft.customerName,
        customerLines: draft.customerLines,
        issuedOn: draft.issuedOn,
        orderNumber: draft.orderNumber,
        number: manualNumber ? number : undefined,
      })
      if (!result.ok) {
        setError(result.error)
        return
      }
      setDraft(null)
      setInvoiceNumber("")
      setNotice(
        result.already
          ? `${draft.orderNumber ? "Этот заказ" : "Этот отчёт"} уже в счетах: ${result.invoice.number}.`
          : `Счёт ${result.invoice.number} создан.`,
      )
      onCreated(result.invoice)
    })
  }

  return (
    <section className="flex flex-col gap-3 rounded-xl border bg-card p-4 print:hidden">
      <div className="flex flex-col gap-1">
        <h2 className="font-medium">Накладная Amazon</h2>
        <p className="text-sm text-muted-foreground">
          Загрузите отчёт Amazon или PDF заказа. В отчёте берутся штуки после возвратов и сумма продаж, комиссии Amazon в счёт не входят. Из PDF берутся покупатель, адрес, товары, доставка и дата заказа.
          {manualNumber
            ? "Номер счёта впишите сами, когда создаёте счёт."
            : `Номер ${nextNumber} ставится, когда вы создаёте счёт.`}{" "}
          Для отчёта период берётся из полей выше.
        </p>
      </div>
      <form action={upload} className="flex flex-wrap items-end gap-3">
        <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm">
          Файл
          <input
            name="invoice"
            type="file"
            accept=".xlsx,.csv,.txt,.tsv,.pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv,application/pdf"
            required
            className="h-10 rounded-lg border bg-background px-2 text-sm file:mr-3 file:border-0 file:bg-transparent file:text-sm"
          />
        </label>
        <Button type="submit" variant="outline" className="h-10" disabled={pending}>
          {pending && !draft ? "Считаю…" : "Загрузить"}
        </Button>
      </form>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {notice ? <p className="text-sm">{notice}</p> : null}
      {draft ? (
        <div className="flex flex-col gap-3">
          <div className="text-sm">
            <div className="font-medium">{draft.customerName}</div>
            {draft.customerLines.map((line) => (
              <div key={line}>{line}</div>
            ))}
            {draft.issuedOn ? <div className="text-muted-foreground">{formatInvoiceDate(draft.issuedOn)}</div> : null}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-muted-foreground">
                <tr>
                  <th className="py-2 pr-3 font-medium">Товар</th>
                  <th className="py-2 pr-3 text-right font-medium">Шт.</th>
                  <th className="py-2 text-right font-medium">Продажи</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((line, index) => (
                  <tr key={`${line.name}-${index}`} className="border-t">
                    <td className="py-2 pr-3">{line.name}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{line.quantity}</td>
                    <td className="py-2 text-right tabular-nums">{formatEuro(line.amount)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t font-medium">
                  <td className="py-2 pr-3">Итого</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{pieces}</td>
                  <td className="py-2 text-right tabular-nums">{formatEuro(total)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            {manualNumber ? (
              <div className="grid gap-1">
                <Label htmlFor="amazon-invoice-number">Номер счёта</Label>
                <Input
                  id="amazon-invoice-number"
                  value={invoiceNumber}
                  onChange={(event) => setInvoiceNumber(event.target.value)}
                  placeholder="R26-1824"
                  className="w-36"
                />
              </div>
            ) : null}
            <Button type="button" disabled={pending} onClick={create}>
              {pending ? "Создаю…" : "Создать счёт"}
            </Button>
          </div>
        </div>
      ) : null}
    </section>
  )
}
