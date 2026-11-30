import type { LedgerEntry } from "@/lib/printen-ledger-types"
import { formatPrice } from "@/lib/product-types"

export function PrintenLedgerBoard({ entries }: { entries: LedgerEntry[] }) {
  const sales = entries.filter((item) => item.kind === "sale" && item.amount > 0)

  if (sales.length === 0) {
    return <p className="text-sm text-muted-foreground">Продаж пока нет.</p>
  }

  return (
    <div className="overflow-x-auto rounded-xl bg-card ring-1 ring-foreground/10">
      <table className="w-full text-left text-sm">
        <thead className="text-muted-foreground">
          <tr>
            <th className="px-4 py-2 font-medium">Когда</th>
            <th className="px-4 py-2 font-medium">Товар</th>
            <th className="px-4 py-2 text-right font-medium">Шт.</th>
            <th className="px-4 py-2 text-right font-medium">Сумма</th>
          </tr>
        </thead>
        <tbody>
          {sales.map((item) => (
            <tr key={item.id} className="border-t">
              <td className="px-4 py-2 whitespace-nowrap">{item.label}</td>
              <td className="px-4 py-2">{item.item}</td>
              <td className="px-4 py-2 text-right tabular-nums">{item.quantity ?? "—"}</td>
              <td className="px-4 py-2 text-right tabular-nums">{formatPrice(item.amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
