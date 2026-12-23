"use client"

import { useState, useTransition } from "react"

import {
  addOfficePurchaseLink,
  removeOfficePurchaseLink,
  updateOfficePurchaseLink,
} from "@/app/(dashboard)/links/actions"
import { buttonVariants } from "@/components/ui/button"
import {
  PURCHASE_KINDS,
  purchaseKindTitle,
  type PurchaseKind,
  type PurchaseLinkBook,
} from "@/lib/purchase-links"
import { cn } from "cn"

export function PurchaseLinks({ book }: { book: PurchaseLinkBook }) {
  const [kind, setKind] = useState<PurchaseKind>("korobki")
  const [title, setTitle] = useState("")
  const [shop, setShop] = useState("")
  const [url, setUrl] = useState("")
  const [note, setNote] = useState("")
  const [error, setError] = useState("")
  const [pending, startTransition] = useTransition()

  function add(event: React.FormEvent) {
    event.preventDefault()
    startTransition(async () => {
      const result = await addOfficePurchaseLink({ title, kind, shop, url, note })
      if (!result.ok) {
        setError("Ссылка не сохранилась. Нужны название, магазин и полный адрес с https://.")
        return
      }
      setTitle("")
      setShop("")
      setUrl("")
      setNote("")
      setError("")
    })
  }

  return (
    <div className="flex flex-col gap-6">
      <form className="grid gap-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10" onSubmit={add}>
        <div className="flex flex-wrap gap-2">
          {PURCHASE_KINDS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={cn(buttonVariants({ variant: kind === item.id ? "default" : "outline" }), "h-9")}
              onClick={() => setKind(item.id)}
            >
              {item.title}
            </button>
          ))}
        </div>
        <input
          className="h-10 rounded-lg border bg-background px-3"
          placeholder="Что закупаем"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          required
        />
        <input
          className="h-10 rounded-lg border bg-background px-3"
          placeholder="Магазин"
          value={shop}
          onChange={(event) => setShop(event.target.value)}
          required
        />
        <input
          className="h-10 rounded-lg border bg-background px-3"
          placeholder="https://"
          value={url}
          onChange={(event) => setUrl(event.target.value)}
          required
        />
        <input
          className="h-10 rounded-lg border bg-background px-3"
          placeholder="Заметка"
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        <button type="submit" className={cn(buttonVariants(), "h-10 w-fit")} disabled={pending}>
          Записать
        </button>
      </form>

      <table className="summary-zebra w-full text-left text-sm">
        <thead>
          <tr>
            <th className="px-3 py-2">Что</th>
            <th className="px-3 py-2">Вид</th>
            <th className="px-3 py-2">Где</th>
            <th className="px-3 py-2">Ссылка</th>
            <th className="px-3 py-2"></th>
          </tr>
        </thead>
        <tbody>
          {book.links.map((item) => (
            <tr key={item.id}>
              <td className="px-3 py-2">
                <p>{item.title}</p>
                {item.note ? <p className="text-xs text-muted-foreground">{item.note}</p> : null}
              </td>
              <td className="px-3 py-2 whitespace-nowrap">{purchaseKindTitle(item.kind)}</td>
              <td className="px-3 py-2 whitespace-nowrap">{item.shop}</td>
              <td className="px-3 py-2">
                <a className="underline" href={item.url} target="_blank" rel="noreferrer">
                  Открыть
                </a>
                <input
                  aria-label={`Адрес: ${item.title}`}
                  className="mt-2 h-8 w-full rounded-md border bg-background px-2 text-xs"
                  defaultValue={item.url}
                  disabled={pending}
                  onBlur={(event) => {
                    const nextUrl = event.target.value.trim()
                    if (!nextUrl || nextUrl === item.url) return
                    startTransition(async () => {
                      const result = await updateOfficePurchaseLink(item.id, { url: nextUrl })
                      if (!result.ok) setError("Адрес не сохранился.")
                      else setError("")
                    })
                  }}
                />
              </td>
              <td className="px-3 py-2">
                <button
                  type="button"
                  className={cn(buttonVariants({ variant: "outline" }), "h-8")}
                  disabled={pending}
                  onClick={() =>
                    startTransition(async () => {
                      await removeOfficePurchaseLink(item.id)
                    })
                  }
                >
                  Убрать
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
