import Link from "next/link"
import { notFound, redirect } from "next/navigation"

import { SummaryActions } from "@/components/summary-actions"
import { Button } from "@/components/ui/button"
import type { SummarySheet } from "@/lib/note-pdf"
import { aboSubscriberId } from "@/lib/abo-cabinet"
import { portalSessionMatches } from "@/lib/b2b-passwords"
import {
  catalogRolls,
  listB2bPortals,
  portalByToken,
  portalLieferscheine,
  portalRolls,
  portalSubscriber,
  type PortalProduct,
} from "@/lib/b2b-portals"
import { readSummaryCorrection, summaryCellKey, type SummaryCorrection } from "@/lib/summary-corrections"
import { saveSummaryEdits } from "@/app/(dashboard)/invoices/summary/actions"
import { deliveryDayClosed, readClosureStore } from "@/lib/bakery-closures"
import { todayInBerlin } from "@/lib/delivery-date"
import { readAllDriverCorrections, slipChanges, type SlipChange } from "@/lib/driver-corrections"
import { addDays, formatEuro, roundMoney } from "@/lib/invoice-math"
import { deliveryUnits, lineBakery, lineMatchesRoll } from "@/lib/delivery-bakeries"
import { normalizeArticle } from "@/lib/product-article"
import { LANDHAUS_SUBSCRIBER_ID, orderChangeIsLate, splitPrintedOrder } from "@/lib/order-changes"
import { nachbestellungGebuehr } from "@/lib/nachbestellung-fee"
import { listSubscribers } from "@/lib/subscribers"
import { subscriptionStopId } from "@/lib/route-stops"
import type { SubscriberSegment } from "@/lib/subscriber-types"

export async function OrderSummary({
  token = "",
  from,
  base = "/order",
  subscriberId: officeSubscriberId,
  edit = false,
}: {
  token?: string
  from?: string
  base?: string
  subscriberId?: string
  edit?: boolean
}) {
  const portal = token ? await portalByToken(token) : null
  const subscriberId = officeSubscriberId || portal?.subscriberId || aboSubscriberId(token)
  if (!subscriberId) notFound()
  if (!edit && !(await portalSessionMatches(subscriberId))) {
    redirect(`/order/login?next=${encodeURIComponent(token)}`)
  }
  const rollPortal =
    portal ?? (await listB2bPortals()).find((item) => item.subscriberId === subscriberId) ?? null

  const subscriber = await portalSubscriber(subscriberId)
  if (!subscriber) notFound()

  const [rolls, notes, driverCorrections, closures, savedEdits, cards, portals] = await Promise.all([
    rollPortal ? portalRolls(rollPortal.bakery, subscriberId) : catalogRolls(subscriberId),
    portalLieferscheine(subscriberId),
    readAllDriverCorrections(),
    readClosureStore(),
    readSummaryCorrection(subscriberId),
    listSubscribers(),
    listB2bPortals(),
  ])
  const cardById = new Map(cards.map((card) => [card.id, card]))
  const portalIds = new Set(portals.map((portal) => portal.subscriberId))
  const today = todayInBerlin()
  const requested = from
  const anchor = requested && /^\d{4}-\d{2}-\d{2}$/.test(requested) ? requested : today
  const period = billingPeriod(subscriber.segment, anchor > today ? today : anchor)
  const halves = monthHalves(subscriber.segment, period.from)
  const secondOpen =
    halves.second != null &&
    notes.some(
      (note) =>
        note.day >= halves.second!.from &&
        note.day <= halves.second!.to &&
        !deliveryDayClosed(note.lines, note.day, closures),
    )
  const ranges = secondOpen && halves.second ? [halves.first, halves.second] : [period]
  const previous = billingPeriod(subscriber.segment, addDays(ranges[0].from, -1))
  const nextStart = addDays(ranges[ranges.length - 1].to, 1)
  const next = nextStart <= today ? billingPeriod(subscriber.segment, nextStart) : null
  const deliveryPrice =
    typeof subscriber.deliveryPrice === "number" && Number.isFinite(subscriber.deliveryPrice)
      ? subscriber.deliveryPrice
      : null

  const summarize = (range: { from: string; to: string }) => {
    const byDay = new Map<string, Map<string, number>>()
    const removedByDay = new Map<string, Set<string>>()
    const columns = new Map<string, Column>()
    const deliveryDays = new Set<string>()
    for (const note of notes) {
      if (note.day < range.from || note.day > range.to) continue
      if (deliveryDayClosed(note.lines, note.day, closures)) continue
      const late =
        subscriberId === LANDHAUS_SUBSCRIBER_ID && note.versions.some((version) => version.at)
          ? splitPrintedOrder(note.day, note.versions)
          : null
      const main = late ? late.main : note.lines
      const additions = late ? late.additions : []
      const driverRows = driverCorrections[note.day]?.[subscriptionStopId(note.subscriberId, note.day)]
      const changes = [
        ...slipChanges(driverRows, main, "main"),
        ...slipChanges(driverRows, additions, "add"),
      ]
      const products = [
        ...correctedLines(pricedLines(rolls, main), changes, "main"),
        ...correctedLines(pricedLines(rolls, additions), changes, "add"),
      ]
      if (products.length === 0 && removedProductNames(note.versions).size === 0) continue
      removedByDay.set(note.day, removedProductNames(note.versions))
      const cells = byDay.get(note.day) ?? new Map<string, number>()
      for (const product of products) {
        const column = rememberColumn(columns, product)
        cells.set(column.key, (cells.get(column.key) ?? 0) + product.quantity)
        const amount = lineAmount(product)
        if (amount == null) column.missingPrice = true
        else column.money = roundMoney((column.money ?? 0) + amount)
        if (column.unitPrice !== product.unitPrice) column.unitPrice = null
      }
      const billable = products.filter((product) => product.quantity > 0)
      if (deliveryPrice != null && billable.length > 0 && !deliveryDays.has(note.day)) {
        deliveryDays.add(note.day)
        const units = deliveryUnits(billable)
        const column = rememberColumn(columns, {
          name: "Lieferung",
          article: "",
          quantity: units,
          unitPrice: deliveryPrice,
        })
        cells.set(column.key, (cells.get(column.key) ?? 0) + units)
        column.money = roundMoney((column.money ?? 0) + deliveryPrice * units)
      }
      const card = cardById.get(note.subscriberId) ?? subscriber
      const gebuehr = nachbestellungGebuehr({
        hasLines: note.lines.some((line) => line.quantity > 0),
        late: note.versions.some((version) => Boolean(version.at && orderChangeIsLate(note.day, version.at))),
        extraDay: !card.deliveryDates.includes(note.day),
        portalOrder: portalIds.has(card.id),
      })
      if (gebuehr > 0 && !deliveryDays.has(`gebuehr:${note.day}`)) {
        deliveryDays.add(`gebuehr:${note.day}`)
        const column = rememberColumn(columns, {
          name: "Gebühr",
          article: "",
          quantity: 1,
          unitPrice: gebuehr,
        })
        cells.set(column.key, (cells.get(column.key) ?? 0) + 1)
        column.money = roundMoney((column.money ?? 0) + gebuehr)
      }
      byDay.set(note.day, cells)
    }

    const orderedColumns = [...columns.values()].sort(byArticle)
    const delivered = [...byDay.keys()].sort()
    for (const column of orderedColumns) {
      column.quantity = 0
      column.money = column.unitPrice == null ? null : 0
    }
    for (const day of delivered) {
      for (const column of orderedColumns) {
        const quantity = editedQuantity(savedEdits, day, column.key, byDay.get(day)?.get(column.key) ?? 0)
        if (quantity <= 0) continue
        column.quantity += quantity
        if (column.unitPrice != null && column.money != null) {
          column.money = roundMoney(column.money + column.unitPrice * quantity)
        }
      }
    }
    let pieces = 0
    let money = 0
    let missingPrice = false
    for (const column of orderedColumns) {
      if (column.name !== "Lieferung") pieces += column.quantity
      if (column.missingPrice) missingPrice = true
      if (column.money != null) money = roundMoney(money + column.money)
    }

    const titled = orderedColumns.map((column) => ({
      column,
      title: savedEdits.names[column.key]?.trim() || columnTitle(column, orderedColumns),
      baseTitle: columnTitle(column, orderedColumns),
    }))
    function shownDate(day: string) {
      return savedEdits.dates[day]?.trim() || dotDate(day)
    }
    function cellsFor(day: string) {
      const cells = byDay.get(day)
      const removed = removedByDay.get(day) ?? new Set<string>()
      return titled.map(({ column }) => {
        const base = cells?.get(column.key) ?? 0
        const quantity = editedQuantity(savedEdits, day, column.key, base)
        const written = savedEdits.cells[summaryCellKey(day, column.key)]
        const zeroed = quantity === 0 && (removed.has(column.name) || written === 0)
        return {
          text: quantity > 0 || zeroed ? String(quantity) : "",
          zeroed,
          base: base > 0 ? String(base) : "",
        }
      })
    }

    const periodLabel = `${dotDate(range.from)} – ${dotDate(range.to)}`
    const discountPercent =
      typeof subscriber.discountPercent === "number" &&
      subscriber.discountPercent > 0 &&
      subscriber.discountPercent <= 100
        ? subscriber.discountPercent
        : 0
    const discountOf = (column: Column) => {
      if (discountPercent <= 0 || column.name === "Lieferung" || column.money == null) return null
      return roundMoney((column.money * discountPercent) / 100)
    }
    const discountSum = roundMoney(
      orderedColumns.reduce((sum, column) => sum + (discountOf(column) ?? 0), 0),
    )
    const payable = roundMoney(money - discountSum)
    const sheet: SummarySheet = {
      customer: subscriber.name,
      period: periodLabel,
      columns: titled.map(({ title }) => title),
      lines: delivered.map((day) => {
        const cells = cellsFor(day)
        return {
          date: shownDate(day),
          quantities: cells.map((cell) => cell.text),
          zeroed: cells.map((cell) => cell.zeroed),
        }
      }),
      footers: [
        { label: "Stück", values: titled.map(({ column }) => String(column.quantity)) },
        {
          label: "Preis",
          values: titled.map(({ column }) => (column.unitPrice == null ? "—" : formatEuro(column.unitPrice))),
        },
        {
          label: "Gesamt",
          values: titled.map(({ column }) => (column.money == null ? "—" : formatEuro(column.money))),
        },
        ...(discountPercent > 0
          ? [
              {
                label: `Rabatt ${discountPercent} %`,
                values: titled.map(({ column }) => {
                  const off = discountOf(column)
                  if (column.name === "Lieferung") return ""
                  return off == null ? "—" : `- ${formatEuro(off)}`
                }),
              },
              {
                label: "Nach Rabatt",
                values: titled.map(({ column }) => {
                  if (column.money == null) return "—"
                  if (column.name === "Lieferung") return formatEuro(column.money)
                  return formatEuro(roundMoney(column.money - (discountOf(column) ?? 0)))
                }),
              },
            ]
          : []),
      ],
      total:
        discountPercent > 0
          ? `${pieces} Stück    ${formatEuro(money)}    nach ${discountPercent}% Rabatt ${formatEuro(payable)}`
          : `${pieces} Stück    ${formatEuro(money)}`,
      note: missingPrice
        ? "Für einzelne Positionen liegt noch kein Preis vor. Diese Stück stehen nicht im Geldbetrag."
        : "",
    }
    return {
      periodLabel,
      sheet,
      titled,
      delivered,
      pieces,
      money,
      payable,
      discountPercent,
      missingPrice,
      cellsFor,
      shownDate,
    }
  }

  const tables = ranges.map((range) => summarize(range))
  const rowShade = (index: number) => (index % 2 === 0 ? "bg-white" : "bg-zinc-100")
  const fieldName = (kind: string, day: string, key = "") =>
    `${kind}__${day}__${encodeURIComponent(key)}`

  function tableBody(table: (typeof tables)[number], fields: boolean) {
    return (
      <div key={table.periodLabel} data-summary-block data-period={table.periodLabel} className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">{table.periodLabel}</p>
          {table.titled.length > 0 ? <SummaryActions sheet={table.sheet} /> : null}
        </div>
        {table.titled.length === 0 ? (
          <p className="rounded-xl bg-card px-4 py-5 ring-1 ring-foreground/10">
            {fields ? "В этом периоде нет заказов." : "In diesem Zeitraum gibt es keine Bestellungen."}
          </p>
        ) : (
          <article data-summary className="mx-auto w-full max-w-4xl overflow-x-auto rounded-xl bg-white px-4 py-3 text-sm text-zinc-900 ring-1 ring-zinc-200">
            <table className="summary-zebra w-full border-separate border-spacing-0">
              <thead>
                <tr className="text-left text-zinc-500">
                  <th className="py-2 pr-6 font-medium" />
                  {table.titled.map(({ column, title, baseTitle }) => (
                    <th key={column.key} className="px-3 py-2 text-right font-medium">
                      {fields ? (
                        <>
                          <input type="hidden" name={fieldName("basename", "", column.key)} value={baseTitle} />
                          <input
                            name={fieldName("name", "", column.key)}
                            defaultValue={title}
                            aria-label="Название"
                            className="h-8 w-28 rounded border border-input bg-transparent px-1 text-right text-[10px]"
                          />
                        </>
                      ) : (
                        title
                      )}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {table.delivered.map((day, index) => {
                  const shade = rowShade(index)
                  return (
                    <tr key={day}>
                      <td className={`whitespace-nowrap py-1.5 pr-6 tabular-nums ${shade}`}>
                        {fields ? (
                          <>
                            <input type="hidden" name={fieldName("basedate", day)} value={dotDate(day)} />
                            <input
                              name={fieldName("date", day)}
                              defaultValue={table.shownDate(day)}
                              aria-label="Дата"
                              className="h-8 w-24 rounded border border-input bg-transparent px-1 text-[10px]"
                            />
                          </>
                        ) : (
                          table.shownDate(day)
                        )}
                      </td>
                      {table.cellsFor(day).map((cell, columnIndex) => {
                        const column = table.titled[columnIndex]?.column
                        if (!column) return null
                        return (
                          <td
                            key={column.key}
                            className={`px-3 py-1.5 text-right tabular-nums ${shade} ${cell.zeroed && !fields ? "font-semibold text-red-700" : ""}`}
                          >
                            {fields ? (
                              <>
                                <input type="hidden" name={fieldName("basecell", day, column.key)} value={cell.base} />
                                <input
                                  name={fieldName("cell", day, column.key)}
                                  defaultValue={cell.text}
                                  inputMode="numeric"
                                  aria-label="Количество"
                                  className={`h-8 w-14 rounded border border-input bg-transparent px-1 text-right text-[10px] ${cell.zeroed ? "font-semibold text-red-700" : ""}`}
                                />
                              </>
                            ) : (
                              cell.text
                            )}
                          </td>
                        )
                      })}
                    </tr>
                  )
                })}
              </tbody>
              <tfoot>
                {table.sheet.footers.map((footer, footerIndex) => (
                  <tr key={footer.label}>
                    <td className={`whitespace-nowrap py-1.5 pr-6 text-zinc-500 ${footerIndex === 0 ? "border-t-2 border-zinc-900" : ""}`}>
                      {footer.label}
                    </td>
                    {footer.values.map((value, columnIndex) => (
                      <td
                        key={table.titled[columnIndex]?.column.key}
                        className={`px-3 py-1.5 text-right tabular-nums ${footerIndex === 0 ? "border-t-2 border-zinc-900" : ""}`}
                      >
                        {value}
                      </td>
                    ))}
                  </tr>
                ))}
                <tr className="summary-total-row font-semibold">
                  <td colSpan={table.titled.length + 1} className="border-t border-zinc-300 py-2 text-right">
                    <span className="mr-6">{table.pieces} Stück</span>
                    <span className="tabular-nums">{formatEuro(table.money)}</span>
                    {table.discountPercent > 0 ? (
                      <span className="ml-6 tabular-nums">
                        nach {table.discountPercent}% Rabatt {formatEuro(table.payable)}
                      </span>
                    ) : null}
                  </td>
                </tr>
              </tfoot>
            </table>
            {table.missingPrice ? (
              <p className="py-2 text-zinc-500">
                Für einzelne Positionen liegt noch kein Preis vor. Diese Stück stehen nicht im Geldbetrag.
              </p>
            ) : null}
          </article>
        )}
      </div>
    )
  }

  return (
    <section
      className="mx-auto flex w-full max-w-4xl flex-col gap-4 print:hidden"
      data-customer={subscriber.name}
    >
      <div className="flex flex-col gap-3">
        <h2 className="text-xl font-semibold tracking-tight">{edit ? "Сводка" : "Zusammenfassung"}</h2>
        {edit ? (
          <p className="text-sm text-muted-foreground">
            Здесь правятся числа, даты строк и названия колонок. Клиент видит уже исправленную таблицу. Пустое число возвращает количество из заказа.
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            className="h-11"
            render={
              <Link
                href={
                  edit
                    ? `/invoices/summary?client=${subscriberId}&from=${previous.from}`
                    : `${base}/${token}/lieferscheine?from=${previous.from}`
                }
              />
            }
          >
            {edit ? "Предыдущий период" : "Vorheriger Zeitraum"}
          </Button>
          {next ? (
            <Button
              variant="outline"
              className="h-11"
              render={
                <Link
                  href={
                    edit
                      ? `/invoices/summary?client=${subscriberId}&from=${next.from}`
                      : `${base}/${token}/lieferscheine?from=${next.from}`
                  }
                />
              }
            >
              {edit ? "Следующий период" : "Nächster Zeitraum"}
            </Button>
          ) : null}
        </div>
      </div>
      {edit ? (
        <form action={saveSummaryEdits} className="flex flex-col gap-4">
          <input type="hidden" name="subscriberId" value={subscriberId} />
          <input type="hidden" name="from" value={from ?? ""} />
          {tables.map((table) => tableBody(table, true))}
          <button type="submit" className="h-11 w-fit rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground">
            Сохранить сводку
          </button>
        </form>
      ) : (
        tables.map((table) => tableBody(table, false))
      )}
    </section>
  )
}

type Column = {
  key: string
  name: string
  article: string
  quantity: number
  money: number | null
  unitPrice: number | null
  missingPrice: boolean
}

function columnTitle(column: Column, columns: Column[]) {
  if (column.name === "Lieferung") return column.name
  const shared = columns.some((item) => item.key !== column.key && item.name === column.name)
  if (!shared) return column.name
  const bakery = lineBakery(column)
  return bakery ? `${column.name} · ${bakery}` : column.name
}

function rememberColumn(
  columns: Map<string, Column>,
  product: { name: string; article: string; quantity: number; unitPrice: number | null },
) {
  const key = product.article ? `sku:${product.article}` : `name:${product.name.toLocaleLowerCase("de-DE")}`
  const current = columns.get(key) ?? {
    key,
    name: product.name,
    article: product.article,
    quantity: 0,
    money: null,
    unitPrice: product.unitPrice,
    missingPrice: false,
  }
  current.quantity += product.quantity
  columns.set(key, current)
  return current
}

function editedQuantity(saved: SummaryCorrection, day: string, key: string, base: number) {
  const written = saved.cells[summaryCellKey(day, key)]
  return written == null ? base : written
}

function removedProductNames(versions: Array<{ lines: Array<{ name: string; quantity: number }> }>) {
  const current = new Map((versions.at(-1)?.lines ?? []).map((line) => [line.name, line.quantity]))
  const names = new Set<string>()
  for (const version of versions) {
    for (const line of version.lines) {
      if (line.quantity > 0 && (current.get(line.name) ?? 0) === 0) names.add(line.name)
    }
  }
  return names
}

function monthHalves(segment: SubscriberSegment, isoDate: string) {
  const match = /^(\d{4})-(\d{2})-/.exec(isoDate)
  const year = match?.[1] ?? ""
  const month = match?.[2] ?? ""
  const first = { from: `${year}-${month}-01`, to: `${year}-${month}-15` }
  if (segment !== "b2b" || !year || !month) return { first, second: null }
  return { first, second: { from: `${year}-${month}-16`, to: monthEnd(isoDate) } }
}

function monthEnd(isoDate: string) {
  const match = /^(\d{4})-(\d{2})-/.exec(isoDate)
  const yearText = match?.[1]
  const monthText = match?.[2]
  const year = Number(yearText)
  const month = Number(monthText)
  if (!year || !month || !yearText || !monthText) return isoDate
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return `${yearText}-${monthText}-${String(last).padStart(2, "0")}`
}

function billingPeriod(segment: SubscriberSegment, isoDate: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate)
  const year = Number(match?.[1])
  const month = Number(match?.[2])
  const day = Number(match?.[3])
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const monthText = String(month).padStart(2, "0")
  if (!year || !month || !day) return { from: isoDate, to: isoDate }
  if (segment === "b2c" || day <= 15) {
    const to = segment === "b2c" ? last : 15
    return {
      from: `${year}-${monthText}-01`,
      to: `${year}-${monthText}-${String(to).padStart(2, "0")}`,
    }
  }
  return {
    from: `${year}-${monthText}-16`,
    to: `${year}-${monthText}-${String(last).padStart(2, "0")}`,
  }
}

function dotDate(isoDate: string) {
  const [year, month, day] = isoDate.split("-")
  if (!year || !month || !day) return isoDate
  return `${day}.${month}.${year}`
}

function pricedLines(
  rolls: PortalProduct[],
  lines: Array<{ name: string; quantity: number; article?: string }>,
) {
  return lines.map((line) => {
    const article = articleFor(rolls, line.name, line.article ?? "")
    return {
      name: line.name,
      article,
      quantity: line.quantity,
      unitPrice: priceFor(rolls, line.name, article),
    }
  })
}

function articleFor(rolls: PortalProduct[], name: string, article: string) {
  const written = normalizeArticle(article)
  if (/^[A-Z]\d+/.test(written)) return written
  const skus = [
    ...new Set(
      rolls
        .filter((product) => product.name === name && product.sku.trim())
        .map((product) => normalizeArticle(product.sku)),
    ),
  ]
  return skus.length === 1 ? skus[0] ?? "" : ""
}

function byArticle(left: Column, right: Column) {
  if (left.name === "Gebühr") return 1
  if (right.name === "Gebühr") return -1
  if (left.name === "Lieferung") return right.name === "Gebühr" ? -1 : 1
  if (right.name === "Lieferung") return left.name === "Gebühr" ? 1 : -1
  const leftKey = articleSortKey(left.article)
  const rightKey = articleSortKey(right.article)
  if (leftKey.group !== rightKey.group) return leftKey.group - rightKey.group
  if (leftKey.letter !== rightKey.letter) return leftKey.letter.localeCompare(rightKey.letter)
  if (leftKey.number !== rightKey.number) return leftKey.number - rightKey.number
  const suffix = leftKey.suffix.localeCompare(rightKey.suffix, "de", { numeric: true })
  if (suffix !== 0) return suffix
  return left.name.localeCompare(right.name, "de")
}

function articleSortKey(article: string) {
  const compact = article.replaceAll(" ", "")
  const match = compact.match(/^([A-Z])(\d+)(.*)$/)
  if (!compact) return { group: 2, letter: "", number: 0, suffix: "" }
  if (!match?.[1] || !match[2]) return { group: 1, letter: "", number: 0, suffix: compact }
  return { group: 0, letter: match[1], number: Number(match[2]), suffix: match[3] ?? "" }
}

function priceFor(rolls: PortalProduct[], name: string, article: string) {
  const sku = normalizeArticle(article)
  const named = rolls.filter((product) => product.name === name && normalizeArticle(product.sku) === sku)
  if (named.length === 1) return named[0]?.price ?? null
  if (/^[A-Z]\d+/.test(sku)) {
    const bySku = rolls.filter((product) => normalizeArticle(product.sku) === sku)
    if (bySku.length === 1) return bySku[0]?.price ?? null
  }
  const byName = rolls.filter((product) => product.name === name || lineMatchesRoll(name, product.name))
  return byName.length === 1 ? byName[0]?.price ?? null : null
}

function correctedLines(
  lines: Array<{ name: string; article: string; quantity: number; unitPrice: number | null }>,
  changes: SlipChange[],
  side: SlipChange["side"],
) {
  const pending = changes.filter((change) => change.side === side)
  return lines.flatMap((line) => {
    const index = pending.findIndex((change) => change.name === line.name)
    const change = index < 0 ? null : pending.splice(index, 1)[0]
    const quantity = change ? change.to : line.quantity
    if (quantity <= 0 || isDeliveryName(line.name)) return []
    return [{ name: change?.nextName || line.name, article: line.article, quantity, unitPrice: line.unitPrice }]
  })
}

function lineAmount(row: { quantity: number; unitPrice: number | null }) {
  if (row.unitPrice == null) return null
  return roundMoney(row.unitPrice * row.quantity)
}

function isDeliveryName(name: string) {
  return /^(lieferung|delivery)$/i.test(name)
}
