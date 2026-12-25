import { amazonPayoutStatusLabel, type AmazonBalances } from "@/lib/amazon-balance"
import { formatPrice } from "@/lib/product-types"

const AMAZON_NAVY = "#232F3E"
const AMAZON_ORANGE = "#FF9900"

function payoutLabel(day: string) {
  const [year, month, date] = day.split("-")
  return year && month && date ? `${date}.${month}.${year}` : day
}

export function FinanceAmazonBalance({ balances }: { balances: AmazonBalances }) {
  return (
    <section
      data-printen-amazon-balance=""
      className="overflow-visible rounded-md p-3 text-white"
      style={{ backgroundColor: AMAZON_NAVY, fontFamily: "Arial, Helvetica, sans-serif" }}
    >
      <div className="flex items-end gap-2">
        <p className="text-lg font-bold leading-none tracking-tight" style={{ color: AMAZON_ORANGE }}>
          amazon
        </p>
        <svg viewBox="0 0 72 16" className="mb-0.5 h-3 w-12" aria-hidden="true">
          <path d="M4 4c14 10 50 10 64 0" fill="none" stroke={AMAZON_ORANGE} strokeWidth="2.4" strokeLinecap="round" />
          <path d="M62 3.2 68 4.2 63.4 8.4" fill={AMAZON_ORANGE} />
        </svg>
      </div>
      <p className="mt-2 text-sm font-medium" style={{ color: AMAZON_ORANGE }}>
        Amazon Payments
      </p>
      {balances.ok ? (
        <div className="mt-2 grid grid-cols-3 gap-2 text-sm">
          <p>
            <span className="block text-white/70">Gesamt</span>
            <span className="font-semibold tabular-nums">{formatPrice(balances.total)}</span>
            {balances.totalAsOf ? <span className="mt-1 block text-xs text-white/70">актуально на {payoutLabel(balances.totalAsOf)}</span> : null}
          </p>
          <p>
            <span className="block text-white/70">einbehalten</span>
            <span className="font-semibold tabular-nums">{formatPrice(balances.deferred)}</span>
            {balances.deferredAsOf ? <span className="mt-1 block text-xs text-white/70">актуально на {payoutLabel(balances.deferredAsOf)}</span> : null}
          </p>
          <p>
            <span className="block text-white/70">verfügbar</span>
            <span className="font-semibold tabular-nums">{formatPrice(balances.available)}</span>
            {balances.nextPayoutDate ? <span className="mt-1 block text-xs text-white/70">выплата {payoutLabel(balances.nextPayoutDate)}{balances.nextPayoutStatus ? `, ${amazonPayoutStatusLabel(balances.nextPayoutStatus)}` : ""}</span> : null}
          </p>
        </div>
      ) : (
        <p className="mt-1 text-sm text-white/80">{balances.error}</p>
      )}
    </section>
  )
}
