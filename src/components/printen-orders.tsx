import { LieferscheinNote } from "@/components/lieferschein-note"
import { PrintenDayOrderForm } from "@/components/printen-day-order-form"
import { OrderCalendar } from "@/components/order-calendar"
import { lieferscheinNumber, portalOrderBounds } from "@/lib/b2b-portals"
import { deskDay, deskDayLabel } from "@/lib/desk-orders"
import { ledgerStock, listLedgerEntries } from "@/lib/printen-ledger"
import {
  listPrintenOrderDays,
  orderPrintenRows,
  printenOrderCatalog,
  printenDayChangesClosed,
  printenSlipLineName,
  readPrintenDayOrder,
  readPrintenItemOrder,
} from "@/lib/printen-day-orders"
import { omitHiddenPrinten, readHiddenPrinten } from "@/lib/printen-hidden"
import { applyPrintenNames, printenDisplayName, readPrintenNames } from "@/lib/printen-names"
import { listPrintenPhotoStamps, printenPhotoKey } from "@/lib/printen-photos"

export async function PrintenOrders({ date }: { date?: string }) {
  const bounds = portalOrderBounds()
  const viewingPast = Boolean(date && /^\d{4}-\d{2}-\d{2}$/.test(date) && date < bounds.min && date >= "2024-01-01")
  const day = viewingPast ? date! : deskDay(date)
  const [entries, stamps, order, ordered, itemOrder] = await Promise.all([
    listLedgerEntries(),
    listPrintenPhotoStamps(),
    readPrintenDayOrder(day),
    listPrintenOrderDays(),
    readPrintenItemOrder(),
  ])
  const names = await readPrintenNames()
  const hidden = await readHiddenPrinten()
  const stock = omitHiddenPrinten(applyPrintenNames(ledgerStock(entries), names), hidden)
  const leftByItem = new Map(stock.map((row) => [`${row.party}\u0000${row.item}`, row.left]))
  const items = orderPrintenRows(printenOrderCatalog(stock, names, hidden), itemOrder).map((row) => {
    const stamp = stamps[printenPhotoKey(row.party, row.item)] ?? ""
    return {
      party: row.party,
      item: row.item,
      left: leftByItem.get(`${row.party}\u0000${row.item}`) ?? 0,
      photo: stamp
        ? `/printen-photo?party=${encodeURIComponent(row.party)}&item=${encodeURIComponent(row.item)}&v=${encodeURIComponent(stamp)}`
        : "",
    }
  })
  const saved = Object.fromEntries(
    (order?.lines ?? []).map((line) => [`${line.party}\u0000${printenDisplayName(line.party, line.item, names)}`, line.quantity]),
  )
  const versions =
    order && order.versions.length > 0
      ? order.versions
      : order && order.lines.length > 0
        ? [
            {
              at: order.updatedAt,
              lines: order.lines.map((line) => ({
                name: printenSlipLineName(line.party, line.item),
                quantity: line.quantity,
              })),
            },
          ]
        : []
  const noteLines = (order?.lines ?? []).flatMap((line) => {
    if (line.quantity <= 0) return []
    const item = printenDisplayName(line.party, line.item, names)
    const stamp = stamps[printenPhotoKey(line.party, item)] ?? stamps[printenPhotoKey(line.party, line.item)] ?? ""
    return [
      {
        name: item,
        quantity: line.quantity,
        unitPrice: null,
        bakery: line.party,
        image: stamp
          ? `/printen-photo?party=${encodeURIComponent(line.party)}&item=${encodeURIComponent(item)}&v=${encodeURIComponent(stamp)}`
          : "",
      },
    ]
  })
  const earliest = [...ordered, viewingPast ? day : bounds.min].sort()[0] ?? bounds.min
  const viewMin = `${earliest.slice(0, 7)}-01`
  const closed = viewingPast || printenDayChangesClosed(day)

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <div className="flex flex-col gap-1">
        <p className="text-lg">{deskDayLabel(day)}</p>
        <p className="text-sm text-muted-foreground">
          {closed
            ? "Nach 12 Uhr kann an diesem Tag nichts mehr geändert werden. Zu sehen sind die Bestellung und die Änderungen."
            : "Alle Printen für den Fahrer."}
        </p>
      </div>
      <OrderCalendar
        token=""
        selected={day}
        min={bounds.min}
        max={bounds.max}
        ordered={ordered}
        closed={[]}
        viewMin={viewMin}
        link="/printen?tab=bestellungen&date={day}"
        hint="Punkt = für diesen Tag ist schon eine Menge gespeichert."
      />
      {closed ? (
        <LieferscheinNote
          number={lieferscheinNumber(day, "P")}
          customerName="Fahrer"
          address={[...new Set(noteLines.map((line) => line.bakery))].join(", ")}
          dayLabel={deskDayLabel(day)}
          lines={noteLines}
          versions={versions}
          showDelivery={false}
          footnote=""
        />
      ) : items.length === 0 ? (
        <p className="rounded-xl bg-card px-4 py-6 text-sm text-muted-foreground ring-1 ring-foreground/10">Keine Printen.</p>
      ) : (
        <PrintenDayOrderForm
          key={day}
          day={day}
          dayLabel={deskDayLabel(day)}
          items={items}
          saved={saved}
          slipNumber={lieferscheinNumber(day, "P")}
          versions={versions}
        />
      )}
    </div>
  )
}
