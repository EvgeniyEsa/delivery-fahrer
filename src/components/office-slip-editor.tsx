import { saveClientSlip } from "@/app/(dashboard)/invoices/summary/actions"
import { ProductNameField } from "@/components/product-name-field"
import { portalLieferscheine, portalSubscriber } from "@/lib/b2b-portals"
import { todayInBerlin } from "@/lib/delivery-date"
import { listProducts } from "@/lib/products"
import type { SubscriberSegment } from "@/lib/subscriber-types"

export async function OfficeSlipEditor({
  subscriberId,
  from,
}: {
  subscriberId: string
  from?: string
}) {
  const [subscriber, catalog] = await Promise.all([portalSubscriber(subscriberId), listProducts()])
  if (!subscriber) return null
  const suggestions = [...new Set(catalog.map((product) => product.name.trim()).filter(Boolean))].sort((left, right) =>
    left.localeCompare(right, "de"),
  )
  const today = todayInBerlin()
  const anchor = from && /^\d{4}-\d{2}-\d{2}$/.test(from) ? from : today
  const period = billingPeriod(subscriber.segment, anchor > today ? today : anchor)
  const notes = (await portalLieferscheine(subscriberId))
    .filter((note) => note.day >= period.from && note.day <= period.to)
    .sort((left, right) => left.day.localeCompare(right.day) || left.address.localeCompare(right.address, "de"))

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 className="text-xl font-semibold tracking-tight">Накладные</h2>
        <p className="text-sm text-muted-foreground">
          {dotDate(period.from)} – {dotDate(period.to)}. Ноль убирает позицию из этой накладной. При вводе названия появляются товары из каталога. Клиент видит изменение, и счёт берёт уже эти числа.
        </p>
      </div>
      {notes.length === 0 ? (
        <p className="rounded-xl bg-card px-4 py-5 ring-1 ring-foreground/10">В этом периоде накладных нет.</p>
      ) : (
        notes.map((note) => (
          <form key={`${note.day}-${note.subscriberId}-${note.address}`} action={saveClientSlip} className="flex flex-col gap-3 rounded-xl bg-card px-4 py-4 ring-1 ring-foreground/10">
            <input type="hidden" name="subscriberId" value={note.subscriberId} />
            <input type="hidden" name="day" value={note.day} />
            <input type="hidden" name="from" value={from ?? ""} />
            <input type="hidden" name="returnClient" value={subscriberId} />
            <p className="font-medium">
              {dotDate(note.day)}
              {note.address ? ` · ${note.address}` : ""}
            </p>
            {note.lines.map((line, index) => (
              <div key={`${line.article}-${line.name}-${index}`} className="flex flex-wrap items-center gap-2">
                <input type="hidden" name={`article__${index}`} value={line.article} />
                <ProductNameField
                  name={`name__${index}`}
                  defaultValue={line.name}
                  suggestions={suggestions}
                  label="Название"
                />
                <input
                  name={`qty__${index}`}
                  defaultValue={String(line.quantity)}
                  inputMode="numeric"
                  aria-label="Количество"
                  className="h-11 w-20 rounded-lg border border-input bg-transparent px-3 text-right text-sm"
                />
              </div>
            ))}
            <div className="flex flex-wrap items-center gap-2">
              <ProductNameField
                name="newName"
                suggestions={suggestions}
                label="Новая позиция"
                placeholder="Новая позиция"
              />
              <input
                name="newQty"
                placeholder="0"
                inputMode="numeric"
                aria-label="Количество новой позиции"
                className="h-11 w-20 rounded-lg border border-input bg-transparent px-3 text-right text-sm"
              />
            </div>
            <button type="submit" className="h-11 w-fit rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground">
              Сохранить накладную
            </button>
          </form>
        ))
      )}
    </section>
  )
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
