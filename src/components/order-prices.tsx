import { formatEuro, roundMoney } from "@/lib/invoice-math"
import { NACHBESTELLUNG_FEE_NOTE } from "@/lib/nachbestellung-fee"

export function OrderPrices({
  lines,
  deliveryPrice,
  units,
  discountPercent = 0,
  gebuehr = 0,
}: {
  lines: Array<{ quantity: number; unitPrice: number | null }>
  deliveryPrice: number | null
  units: number
  discountPercent?: number
  gebuehr?: number
}) {
  const picked = lines.filter((line) => line.quantity > 0)
  const missing = picked.some((line) => line.unitPrice == null)
  // Goods stay at the catalog unit price. Do not add 35% and do not subtract the
  // Heidbüchel purchase discount: B2C pays the same Bruttopreis as the offline shop.
  const goods = roundMoney(
    picked.reduce((sum, line) => sum + (line.unitPrice == null ? 0 : line.unitPrice * line.quantity), 0),
  )
  const percent = discountPercent > 0 && discountPercent <= 100 ? discountPercent : 0
  const discount = percent > 0 && picked.length > 0 ? roundMoney((goods * percent) / 100) : 0
  const goodsNet = roundMoney(goods - discount)
  const deliveries = units > 0 ? units : 0
  const delivery =
    typeof deliveryPrice === "number" && deliveries > 0 ? roundMoney(deliveryPrice * deliveries) : null
  const fee = gebuehr > 0 ? roundMoney(gebuehr) : 0
  const total = delivery != null && !missing ? roundMoney(goodsNet + delivery + fee) : null

  return (
    <div data-tour="prices" className="flex flex-col gap-1 rounded-xl bg-sky-100 px-4 py-3 text-sky-950">
      {picked.length > 0 ? (
        <p className="flex justify-between gap-3">
          <span>Waren</span>
          <span className="tabular-nums">{formatEuro(goods)}</span>
        </p>
      ) : null}
      {discount > 0 ? (
        <p className="flex justify-between gap-3">
          <span>Rabatt {percent} %</span>
          <span className="tabular-nums">- {formatEuro(discount)}</span>
        </p>
      ) : null}
      <p className="flex justify-between gap-3">
        <span>Lieferkosten</span>
        <span className="text-right tabular-nums">
          {typeof deliveryPrice !== "number"
            ? "steht noch nicht fest"
            : deliveries > 1
              ? `${deliveries} × ${formatEuro(deliveryPrice)} = ${formatEuro(delivery ?? 0)}`
              : deliveries === 1
                ? formatEuro(deliveryPrice)
                : `${formatEuro(deliveryPrice)} je Bäckerei`}
        </span>
      </p>
      {fee > 0 ? (
        <>
          <p className="flex justify-between gap-3">
            <span>Gebühr</span>
            <span className="tabular-nums">{formatEuro(fee)}</span>
          </p>
          <p className="text-sm">{NACHBESTELLUNG_FEE_NOTE}</p>
        </>
      ) : null}
      {total != null ? (
        <p className="flex justify-between gap-3 border-t border-sky-300 pt-1 font-semibold">
          <span>Gesamt</span>
          <span className="tabular-nums">{formatEuro(total)}</span>
        </p>
      ) : null}
      {missing ? <p className="text-sm">Für einzelne Artikel liegt noch kein Preis vor.</p> : null}
    </div>
  )
}
