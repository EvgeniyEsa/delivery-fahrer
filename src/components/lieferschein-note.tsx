import { Fragment } from "react"

import type { PortalNoteLine } from "@/lib/b2b-portals"
import { ORDER_BAKERIES } from "@/lib/delivery-bakeries"
import type { OrderVersion } from "@/lib/order-changes"
import { OrderHistory } from "@/components/order-history"

const BAKERY_TONE: Record<string, string> = {
  Heidbüchel: "text-orange-700",
  Moss: "text-emerald-700",
  Kockartz: "text-sky-800",
}

export type SlipChange = {
  side: "main" | "add"
  name: string
  from: number
  to: number
  nextName: string
}

export function LieferscheinNote({
  number,
  customerName,
  address,
  dayLabel,
  lines,
  extras = [],
  changes = [],
  versions = [],
  showDelivery = true,
  footnote = "Die Rechnung stellen wir alle zwei Wochen aus.",
}: {
  number: string | null
  customerName: string
  address: string
  dayLabel: string
  lines: PortalNoteLine[]
  extras?: Array<{ title: string; lines: Array<{ name: string; quantity: number; bakery?: string }> }>
  changes?: SlipChange[]
  versions?: OrderVersion[]
  showDelivery?: boolean
  footnote?: string
}) {
  const pending = [...changes]
  const mainRows = lines.map((line) => ({ line, change: takeChange(pending, "main", line.name) }))
  const extraRows = extras.map((block) => ({
    title: block.title,
    rows: block.lines.map((line) => ({ line, change: takeChange(pending, "add", line.name) })),
  }))
  const productRows = [...mainRows, ...extraRows.flatMap((block) => block.rows)]
  const pieces = productRows.reduce((sum, row) => sum + (row.change ? row.change.to : row.line.quantity), 0)
  const bakeries = bakeriesOnSlip(productRows, true)
  const markBakery = bakeries.length > 1
  const orderedDeliveries = deliveryCount(productRows, false)
  const deliveries = deliveryCount(productRows, true)
  return (
    <article className="rounded-xl bg-white px-4 py-5 text-zinc-900 ring-1 ring-zinc-200 print:break-after-page print:rounded-none print:ring-0">
      <header>
        <div className="flex items-center justify-between gap-4">
          <img src="/brand/brotli.png" alt="Brötli" className="h-8 w-auto" />
          <h2 className="text-2xl font-semibold leading-none tracking-tight">
            Lieferschein{number == null ? "" : ` ${number}`}
          </h2>
        </div>
        <p className="mt-1 text-right text-sm leading-5">Lieferdatum: {dayLabel}</p>
      </header>
      <div className="mt-4 text-sm leading-5">
        <div className="font-semibold">{customerName}</div>
        {address ? <div>{address}</div> : null}
      </div>
      <table className="mt-4 w-full text-sm">
        <thead className="text-left text-zinc-500">
          <tr>
            <th className="py-2 font-medium">Produkt</th>
            <th className="py-2 text-right font-medium">Menge</th>
          </tr>
        </thead>
        <tbody>
          {lines.length === 0 && extras.length === 0 ? (
            <tr>
              <td className="py-2 text-zinc-500" colSpan={2}>
                Noch keine Menge eingetragen.
              </td>
            </tr>
          ) : null}
          {mainRows.map((row, index) => (
            <SlipRow key={`${row.line.name}-${row.line.bakery ?? ""}-${index}`} row={row} markBakery={markBakery} />
          ))}
          {extraRows.map((block) => (
            <Fragment key={block.title}>
              {block.rows.map((row, index) => (
                <SlipRow key={`${block.title}-${row.line.name}-${row.line.bakery ?? ""}-${index}`} row={row} markBakery={markBakery} />
              ))}
            </Fragment>
          ))}
          {showDelivery ? (
            <tr className="border-t">
              <td className="py-2 pr-3">
                Lieferung
                {orderedDeliveries !== deliveries ? (
                  <div className="mt-1 text-sm leading-5 text-zinc-700">Korrektur vom Fahrer</div>
                ) : null}
              </td>
              <td className="py-2 text-right align-top tabular-nums">
                {orderedDeliveries !== deliveries ? (
                  <>
                    <span className="mr-2 text-zinc-400 line-through decoration-2">{orderedDeliveries}</span>
                    <span className="text-base font-semibold text-orange-600">{deliveries}</span>
                  </>
                ) : (
                  deliveries
                )}
              </td>
            </tr>
          ) : null}
        </tbody>
      </table>
      <div className="mt-3 flex justify-between border-t pt-3 font-semibold">
        <span>Stück</span>
        <span className="tabular-nums">{pieces}</span>
      </div>
      {footnote ? <p className="mt-3 text-sm text-zinc-500">{footnote}</p> : null}
      <OrderHistory versions={versions} />
    </article>
  )
}

function takeChange(pending: SlipChange[], side: SlipChange["side"], name: string) {
  const index = pending.findIndex((change) => change.side === side && change.name === name)
  if (index < 0) return null
  return pending.splice(index, 1)[0] ?? null
}

function bakeriesOnSlip(
  rows: Array<{ line: { quantity: number; bakery?: string }; change: SlipChange | null }>,
  corrected: boolean,
) {
  const found = new Set<string>()
  for (const row of rows) {
    const quantity = rowQuantity(row, corrected)
    if (quantity <= 0) continue
    if (row.line.bakery) found.add(row.line.bakery)
  }
  return ORDER_BAKERIES.filter((bakery) => found.has(bakery))
}

function deliveryCount(
  rows: Array<{ line: { quantity: number; bakery?: string }; change: SlipChange | null }>,
  corrected: boolean,
) {
  const bakeries = bakeriesOnSlip(rows, corrected)
  if (bakeries.length > 0) return bakeries.length
  const pieces = rows.reduce((sum, row) => sum + rowQuantity(row, corrected), 0)
  if (pieces > 0) return 1
  return rows.length > 0 ? 0 : 1
}

function rowQuantity(
  row: { line: { quantity: number }; change: SlipChange | null },
  corrected: boolean,
) {
  if (!corrected) return row.line.quantity
  return row.change ? row.change.to : row.line.quantity
}

function SlipRow({
  row,
  markBakery,
}: {
  row: { line: { name: string; quantity: number; bakery?: string; image?: string }; change: SlipChange | null }
  markBakery: boolean
}) {
  const change = row.change
  const name = change?.nextName || row.line.name
  const quantity = change ? change.to : row.line.quantity
  const bakery = row.line.bakery ?? ""
  const tone = markBakery && bakery ? BAKERY_TONE[bakery] ?? "text-zinc-700" : ""
  const product = (
    <div className="flex items-center gap-2">
      {row.line.image ? (
        <img src={row.line.image} alt="" className="size-12 shrink-0 rounded-md object-cover" />
      ) : null}
      <div className={tone}>
        {name}
        {tone ? <span className="ml-2 text-xs font-medium">{` · ${bakery}`}</span> : null}
      </div>
    </div>
  )
  if (!change) {
    return (
      <tr className="border-t">
        <td className="py-2 pr-3">{product}</td>
        <td className={`py-2 text-right tabular-nums ${quantity === 0 ? "font-semibold text-red-700" : ""}`}>
          {quantity}
        </td>
      </tr>
    )
  }
  const quantityChanged = change.from !== quantity
  return (
    <tr className="border-t">
      <td className="py-2 pr-3">{product}</td>
      <td className="py-2 text-right align-top tabular-nums">
        <span className="mr-2 text-zinc-400 line-through decoration-2">{change.from}</span>
        <span
          className={
            quantityChanged || quantity === 0
              ? "text-base font-semibold text-red-700"
              : "text-base font-semibold"
          }
        >
          {quantity}
        </span>
      </td>
    </tr>
  )
}
