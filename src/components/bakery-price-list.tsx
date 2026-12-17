"use client"

import { useActionState, useState } from "react"

import { uploadBakeryPriceList } from "@/app/(dashboard)/bakery/actions"
import { Button } from "@/components/ui/button"
import { ORDER_BAKERIES } from "@/lib/delivery-bakeries"
import type { BakeryPriceStore } from "@/lib/bakery-prices"
import type { ClientBakery } from "@/lib/order-changes"
import { formatPrice } from "@/lib/product-types"

export function BakeryPriceList({ lists }: { lists: BakeryPriceStore }) {
  const [bakery, setBakery] = useState<ClientBakery>("Heidbüchel")
  const [state, upload, pending] = useActionState(uploadBakeryPriceList, null)
  const current = lists[bakery]
  const uploaded = current
    ? new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeStyle: "short" }).format(new Date(current.uploadedAt))
    : ""

  return (
    <section className="flex flex-col gap-4 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
      <div className="flex flex-col gap-1">
        <h2 className="font-medium">Прайс-лист</h2>
        <p className="text-sm text-muted-foreground">
          Выберите пекарню и загрузите актуальный прайс. Эти цены встанут во все счета. Новый файл заменяет предыдущий.
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {ORDER_BAKERIES.map((name) => (
          <Button key={name} type="button" variant={bakery === name ? "default" : "outline"} onClick={() => setBakery(name)}>
            {name}
            {lists[name] ? ` · ${lists[name].rows.length}` : ""}
          </Button>
        ))}
      </div>
      <form action={upload} className="flex flex-wrap items-end gap-3">
        <input type="hidden" name="bakery" value={bakery} />
        <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm">
          Файл прайса
          <input
            name="file"
            type="file"
            accept="application/pdf,.pdf,.csv,.txt,.tsv,text/plain,text/csv"
            required
            className="h-10 rounded-lg border bg-background px-2 text-sm file:mr-3 file:border-0 file:bg-transparent file:text-sm"
          />
        </label>
        <Button type="submit" className="h-10" disabled={pending}>
          {pending ? "Читаю…" : "Загрузить прайс"}
        </Button>
      </form>
      {state?.ok ? <p className="text-sm text-green-700">В прайсе {state.count} позиций.</p> : null}
      {state && !state.ok ? <p className="text-sm text-destructive">{state.error}</p> : null}
      {current ? (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-muted-foreground">
            {uploaded}. {current.rows.length} позиций. {current.fileName}
          </p>
          <div className="max-h-80 overflow-auto rounded-lg border">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-card text-left text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">Позиция</th>
                  <th className="px-3 py-2 text-right font-medium">Цена</th>
                </tr>
              </thead>
              <tbody>
                {current.rows.map((row) => (
                  <tr key={`${row.name}-${row.price}`} className="border-t">
                    <td className="px-3 py-1.5">{row.name}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{formatPrice(row.price)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Прайса ещё нет. Пока в счетах остаются цены из каталога.</p>
      )}
    </section>
  )
}
