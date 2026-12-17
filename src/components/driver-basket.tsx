"use client"

import { useActionState, useMemo, useState } from "react"

import { loadDriverShelf, saveDriverBasket } from "@/app/driver/actions"
import { DriverPhoto } from "@/components/driver-photo"
import { buttonVariants } from "@/components/ui/button"
import { useDriverPhrase } from "@/components/driver-prefs"
import {
  FREE_ROLLS,
  isCheapRoll,
  quoteBasket,
  type BasketPick,
  type BasketProduct,
} from "@/lib/driver-basket-math"
import { formatPrice } from "@/lib/product-types"
import { cn } from "cn"

const EMPTY = { saved: false, error: "" }

export function DriverBasket({
  day,
  editable,
  items,
  saved,
  charge,
}: {
  day: string
  editable: boolean
  items: BasketProduct[]
  saved: BasketPick[]
  charge: number
}) {
  const { t } = useDriverPhrase()
  const [shelf, setShelf] = useState(items)
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [quantities, setQuantities] = useState<Record<string, number>>(() =>
    Object.fromEntries(saved.map((line) => [line.productId, line.quantity])),
  )
  const [query, setQuery] = useState("")
  const [more, setMore] = useState(false)
  const [state, action, pending] = useActionState(saveDriverBasket, EMPTY)
  const picks = useMemo(
    () =>
      Object.entries(quantities).flatMap(([productId, quantity]) =>
        quantity > 0 ? [{ productId, quantity }] : [],
      ),
    [quantities],
  )
  const quote = useMemo(() => quoteBasket(picks, shelf), [picks, shelf])
  const byId = useMemo(() => new Map(quote.lines.map((line) => [line.productId, line])), [quote.lines])
  const photos = useMemo(() => new Map(shelf.map((item) => [item.id, item.image])), [shelf])
  const needle = query.trim().toLocaleLowerCase("de-DE")
  const visible = shelf.filter((item) => !needle || item.name.toLocaleLowerCase("de-DE").includes(needle))
  const cheap = visible.filter((item) => isCheapRoll(item))
  const rest = visible.filter((item) => !isCheapRoll(item))
  const left = Math.max(0, FREE_ROLLS - quote.freePieces)
  const shown = !editable || shelf.length === 0 ? charge : quote.charge

  async function openShelf() {
    setOpen(true)
    if (shelf.length > 0 || loading) return
    setLoading(true)
    try {
      setShelf(await loadDriverShelf())
    } finally {
      setLoading(false)
    }
  }

  if (!editable && saved.length === 0) return null

  function setQuantity(id: string, next: number) {
    setQuantities((current) => {
      const copy = { ...current }
      if (next <= 0) delete copy[id]
      else copy[id] = next
      return copy
    })
  }

  return (
    <section className="rounded-2xl bg-card p-4 ring-1 ring-foreground/10">
      <h2 className="text-lg font-semibold">{editable ? t("basketTitle") : t("basketYours")}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{editable ? t("basketFreeHint") : t("basketLocked")}</p>
      <p className="mt-3 text-sm text-muted-foreground">{t("basketDeduct")}</p>
      <p className="text-2xl font-semibold tabular-nums">{formatPrice(shown)}</p>
      {editable ? (
        <p className="mt-1 text-sm text-muted-foreground">
          {left > 0 ? t("basketLeft", { count: left }) : t("basketFull")}
        </p>
      ) : null}
      {editable && !open ? (
        <button
          type="button"
          className={cn(buttonVariants({ variant: "outline" }), "mt-4 h-12 text-base")}
          onClick={() => void openShelf()}
        >
          {t("basketOpen")}
        </button>
      ) : null}
      {editable && open && loading ? (
        <p className="mt-4 text-sm text-muted-foreground">{t("basketLoading")}</p>
      ) : null}
      {(!editable || !open) && quote.lines.length > 0 ? (
        <ul className="mt-4 flex flex-col gap-2">
          {quote.lines.map((line) => (
            <li key={line.productId} className="flex items-center justify-between gap-3 text-sm">
              <span className="flex min-w-0 items-center gap-2">
                {photos.get(line.productId) ? (
                  <DriverPhoto name={line.name} src={photos.get(line.productId) ?? ""} compact />
                ) : null}
                <span className="min-w-0">
                  {line.quantity} × {line.name}
                  <span className="text-muted-foreground"> · {line.bakery}</span>
                </span>
              </span>
              <span className="shrink-0 tabular-nums">{line.charge === 0 ? t("basketGratis") : formatPrice(line.charge)}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {editable && open && !loading ? (
        <form action={action} className="mt-4 flex flex-col gap-4">
          <input type="hidden" name="day" value={day} />
          <input type="hidden" name="lines" value={JSON.stringify(picks)} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") event.preventDefault()
            }}
            placeholder={t("basketSearch")}
            autoComplete="off"
            className="h-12 rounded-xl border bg-background px-3 text-base"
          />
            <Shelf
              title={t("basketFree")}
              hint=""
              items={cheap}
            quantities={quantities}
            quoted={byId}
            onChange={setQuantity}
          />
          {more || needle ? (
            <Shelf
              title={t("basketHalf")}
              hint={t("basketHalfHint")}
              items={rest}
              quantities={quantities}
              quoted={byId}
              onChange={setQuantity}
            />
          ) : (
            <>
              {rest.some((item) => (quantities[item.id] ?? 0) > 0) ? (
                <Shelf
                  title={t("basketHalf")}
                  hint=""
                  items={rest.filter((item) => (quantities[item.id] ?? 0) > 0)}
                  quantities={quantities}
                  quoted={byId}
                  onChange={setQuantity}
                />
              ) : null}
              <button
                type="button"
                className={cn(buttonVariants({ variant: "outline" }), "h-12 text-base")}
                onClick={() => setMore(true)}
              >
                {t("basketMore")}
              </button>
            </>
          )}
          {state.error ? <p className="text-sm text-destructive">{state.error}</p> : null}
          {state.saved ? <p className="text-sm text-muted-foreground">{t("basketSaved")}</p> : null}
          <button className={cn(buttonVariants(), "h-12 text-base")} disabled={pending || shelf.length === 0}>
            {t("basketSave")}
          </button>
        </form>
      ) : null}
    </section>
  )
}

function Shelf({
  title,
  hint,
  items,
  quantities,
  quoted,
  onChange,
}: {
  title: string
  hint: string
  items: BasketProduct[]
  quantities: Record<string, number>
  quoted: Map<string, { free: number; charge: number }>
  onChange: (id: string, next: number) => void
}) {
  const { t } = useDriverPhrase()
  if (items.length === 0) return null
  return (
    <div>
      <p className="text-sm font-medium">{title}</p>
      {hint ? <p className="text-sm text-muted-foreground">{hint}</p> : null}
      <ul className="mt-2 flex flex-col gap-2">
        {items.map((item) => {
          const quantity = quantities[item.id] ?? 0
          const line = quoted.get(item.id)
          return (
            <li key={item.id} className="flex items-center gap-3 rounded-xl bg-muted px-3 py-2">
              <DriverPhoto name={item.name} src={item.image} compact />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{item.name}</p>
                <p className="text-sm text-muted-foreground">
                  {item.bakery} · {formatPrice(item.price)}
                  {line && line.free > 0 ? ` · ${line.free} ${t("basketGratis")}` : ""}
                  {line && line.charge > 0 ? ` · ${formatPrice(line.charge)}` : ""}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Step label="−" disabled={quantity <= 0} onClick={() => onChange(item.id, quantity - 1)} />
                <span className="w-6 text-center text-base font-semibold tabular-nums">{quantity}</span>
                <Step label="+" disabled={quantity >= 30} onClick={() => onChange(item.id, quantity + 1)} />
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function Step({ label, disabled, onClick }: { label: string; disabled: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="flex size-10 items-center justify-center rounded-full border bg-background text-lg disabled:opacity-40"
    >
      {label}
    </button>
  )
}
