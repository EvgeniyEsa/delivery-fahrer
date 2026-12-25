"use client"

import { Fragment, useActionState, useEffect, useRef, useState } from "react"

import { submitB2bOrder, type PortalOrderState } from "@/app/order/[token]/actions"
import { LieferscheinNote } from "@/components/lieferschein-note"
import { DriverPhoto } from "@/components/driver-photo"
import { Button } from "@/components/ui/button"
import { bakeriesInButtonOrder, bakeriesInLines, breadCanSlice, lineBakery, orderedBreadName } from "@/lib/delivery-bakeries"
import { isBioBrotchen } from "@/lib/portal-bio-brotchen"
import { formatEuro } from "@/lib/invoice-math"
import { OrderPrices } from "@/components/order-prices"
import { formatOrderClock, orderChangeIsLate, type OrderVersion } from "@/lib/order-changes"
import { nachbestellungChargeIsLate, nachbestellungGebuehr } from "@/lib/nachbestellung-fee"

type Roll = {
  id: string
  name: string
  image: string
  group: string
  price: number | null
  sku?: string
  bakery?: string
}

type AddressOrder = {
  subscriberId: string
  address: string
  saved: Record<string, number>
  sliced?: Record<string, boolean>
  versions: OrderVersion[]
  lieferscheinNumber: string | null
}

export function B2bAddressOrders({
  token,
  day,
  dayLabel,
  customerName,
  rolls,
  addresses,
  orderOpen,
  closedMessage,
  deliveryPrice = null,
  discountPercent = 0,
  nachbestellungLateNow = false,
  closedBakeries = [],
  closedMessages = {},
  initialBakery = "",
}: {
  token: string
  day: string
  dayLabel: string
  customerName: string
  rolls: Roll[]
  addresses: AddressOrder[]
  orderOpen: boolean
  closedMessage: string
  deliveryPrice?: number | null
  discountPercent?: number
  nachbestellungLateNow?: boolean
  closedBakeries?: string[]
  closedMessages?: Record<string, string>
  initialBakery?: string
}) {
  const [state, action, pending] = useActionState(submitB2bOrder, null)
  const [quantities, setQuantities] = useState(() =>
    Object.fromEntries(addresses.map((address) => [address.subscriberId, address.saved])),
  )
  const [slices, setSlices] = useState(() =>
    Object.fromEntries(addresses.map((address) => [address.subscriberId, address.sliced ?? {}])),
  )
  const saved = savedByAddress(addresses, state)
  const savedSlices = slicesByAddress(addresses, state)
  const histories = Object.fromEntries(
    addresses.map((address) => [address.subscriberId, historyFor(address, state)]),
  )
  const [selectedId, setSelectedId] = useState(addresses[0]?.subscriberId ?? "")
  const selected = addresses.find((address) => address.subscriberId === selectedId) ?? addresses[0]
  const shown = selected ? [selected] : []
  const hasLieferschein = shown.some((address) => (histories[address.subscriberId]?.length ?? 0) > 0)
  const editing = shown.some((address) => {
    const current = quantities[address.subscriberId] ?? {}
    const currentSlices = slices[address.subscriberId] ?? {}
    return (
      quantitiesDiffer(rolls, current, saved[address.subscriberId] ?? {}) ||
      slicesDiffer(rolls, currentSlices, savedSlices[address.subscriberId] ?? {})
    )
  })
  const [armed, setArmed] = useState(false)
  const review = hasLieferschein && !armed
  const locked = review || !orderOpen
  const notice = useRef<HTMLParagraphElement>(null)
  const orderList = useRef<HTMLDivElement>(null)
  const changeButton = useRef<HTMLDivElement>(null)
  const closedNote = useRef<HTMLParagraphElement>(null)
  const closedTimer = useRef(0)
  const [lockHint, setLockHint] = useState(false)
  const [closedPulse, setClosedPulse] = useState(false)
  const bakeries = bakeriesInButtonOrder(rolls.flatMap((roll) => (roll.bakery ? [roll.bakery] : [])))
  const [bakery, setBakery] = useState(bakeries.includes(initialBakery) ? initialBakery : bakeries[0] ?? "")
  const visible = bakery ? rolls.filter((roll) => roll.bakery === bakery) : rolls
  const closed = new Set(closedBakeries)

  useEffect(() => {
    if (state?.ok) setArmed(false)
  }, [state])

  useEffect(() => {
    if (!state) return
    const show = () => {
      const element = notice.current
      if (!element) return
      element.focus({ preventScroll: true })
      element.scrollIntoView({ behavior: "smooth", block: "center" })
    }
    show()
    const timers = [250, 700].map((delay) => window.setTimeout(show, delay))
    return () => {
      for (const timer of timers) window.clearTimeout(timer)
    }
  }, [state])

  useEffect(() => () => window.clearTimeout(closedTimer.current), [])

  function askBeforeChange() {
    if (!orderOpen) return
    setLockHint(true)
    changeButton.current?.scrollIntoView({ behavior: "smooth", block: "center" })
  }

  function showClosedRule() {
    const element = closedNote.current
    if (!element) return
    element.scrollIntoView({ behavior: "smooth", block: "center" })
    element.focus({ preventScroll: true })
    setClosedPulse(true)
    window.clearTimeout(closedTimer.current)
    closedTimer.current = window.setTimeout(() => setClosedPulse(false), 1800)
  }

  function chooseAddress(subscriberId: string) {
    setSelectedId(subscriberId)
    setArmed(false)
    setLockHint(false)
  }

  function beginChange() {
    setArmed(true)
    setLockHint(false)
    orderList.current?.scrollIntoView({ behavior: "smooth", block: "start" })
  }

  const savedAt = addresses
    .flatMap((address) => histories[address.subscriberId] ?? [])
    .map((version) => version.at)
    .filter((at): at is string => Boolean(at))
    .sort()
    .at(-1)

  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="day" value={day} />
      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium">Lieferadresse</p>
        <div className="grid gap-2 sm:grid-cols-2">
          {addresses.map((address) => {
            const active = address.subscriberId === selected?.subscriberId
            return (
              <button
                key={address.subscriberId}
                type="button"
                onClick={() => chooseAddress(address.subscriberId)}
                className={`rounded-xl border px-3 py-3 text-left text-sm font-medium ${active ? "bg-primary text-primary-foreground" : "bg-background"}`}
              >
                {address.address}
              </button>
            )
          })}
        </div>
      </div>
      {bakeries.length > 1 ? (
        <div data-tour="bakery" className="grid grid-cols-3 gap-2">
          {bakeries.map((name) => (
            <button
              key={name}
              type="button"
              onClick={() => setBakery(name)}
              className={`h-11 rounded-xl border text-sm font-medium ${bakery === name ? "bg-primary text-primary-foreground" : "bg-background"}`}
            >
              {name}
            </button>
          ))}
        </div>
      ) : null}
      {bakery && closed.has(bakery) && closedMessages[bakery] ? (
        <p
          ref={closedNote}
          tabIndex={-1}
          role="status"
          className={`rounded-xl bg-amber-100 px-4 py-3 text-amber-950 outline-none ${closedPulse ? "ring-2 ring-amber-700" : ""}`}
        >
          {closedMessages[bakery]}
        </p>
      ) : null}
      <div ref={orderList} className="flex flex-col gap-6">
        {shown.map((address) => {
          const current = quantities[address.subscriberId] ?? {}
          const history = histories[address.subscriberId] ?? []
          const currentSlices = slices[address.subscriberId] ?? {}
          const lines = rolls.flatMap((roll) => {
            const quantity = current[roll.id] ?? 0
            if (quantity <= 0) return []
            const name = orderedBreadName(roll.name, roll.group, Boolean(currentSlices[roll.id]), roll.bakery)
            const bakery = lineBakery({ name, article: roll.sku, bakery: roll.bakery })
            return [{ name, quantity, unitPrice: roll.price, bakery: bakery || undefined }]
          })
          return (
            <section key={address.subscriberId} className="flex flex-col gap-3">
              <input type="hidden" name="stop" value={address.subscriberId} />
              {rolls
                .filter((roll) => bakery && roll.bakery !== bakery)
                .map((roll) => (
                  <input
                    key={roll.id}
                    type="hidden"
                    name={`qty-${address.subscriberId}-${roll.id}`}
                    value={current[roll.id] ?? 0}
                  />
                ))}
              {rolls
                .filter((roll) => breadCanSlice(roll))
                .map((roll) => (
                  <input
                    key={`slice-${roll.id}`}
                    type="hidden"
                    name={`slice-${address.subscriberId}-${roll.id}`}
                    value={currentSlices[roll.id] ? "1" : ""}
                  />
                ))}
              <h2 className="text-lg font-semibold tracking-tight">{address.address}</h2>
              <div
                data-tour={address.subscriberId === shown[0]?.subscriberId ? "quantity" : undefined}
                className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10"
              >
                <table className="w-full text-left">
                  <thead className="bg-muted/60 text-sm">
                    <tr>
                      <th className="px-3 py-3 font-medium">Artikel</th>
                      <th className="px-3 py-3 text-right font-medium">Menge</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((roll, index) => (
                      <Fragment key={roll.id}>
                        {index === 0 || visible[index - 1]?.group !== roll.group ? (
                          <tr className="border-t bg-muted/40">
                            <td className="px-3 py-2 text-sm font-semibold" colSpan={2}>
                              {roll.group}
                            </td>
                          </tr>
                        ) : null}
                        <tr className="border-t">
                          <td className="px-3 py-3" colSpan={2}>
                            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                                <div className="flex items-center gap-3">
                                  <DriverPhoto src={roll.image} name={roll.name} box="size-16" />
                                  <span className="flex min-w-0 flex-col">
                                    <span className="font-medium" data-portal-bio={isBioBrotchen(roll.name) ? "" : undefined}>
                                      {roll.name}
                                    </span>
                                    {typeof roll.price === "number" ? (
                                      <span className="text-sm tabular-nums text-muted-foreground">{formatEuro(roll.price)}</span>
                                    ) : null}
                                  </span>
                                </div>
                                {breadCanSlice(roll) ? (
                                  <SliceChoice
                                    value={Boolean(currentSlices[roll.id])}
                                    locked={locked || closed.has(roll.bakery ?? "")}
                                    onLocked={() => {
                                      if (closed.has(roll.bakery ?? "")) {
                                        showClosedRule()
                                        return
                                      }
                                      askBeforeChange()
                                    }}
                                    onChange={(next) =>
                                      setSlices((previous) => ({
                                        ...previous,
                                        [address.subscriberId]: {
                                          ...previous[address.subscriberId],
                                          [roll.id]: next,
                                        },
                                      }))
                                    }
                                  />
                                ) : null}
                              </div>
                              <QuantityStepper
                                name={`qty-${address.subscriberId}-${roll.id}`}
                                label={`${address.address} ${roll.name}`}
                                value={current[roll.id] ?? 0}
                                locked={locked || closed.has(roll.bakery ?? "")}
                                onLocked={() => {
                                  if (closed.has(roll.bakery ?? "")) {
                                    showClosedRule()
                                    return
                                  }
                                  askBeforeChange()
                                }}
                                onChange={(quantity) =>
                                  setQuantities((previous) => ({
                                    ...previous,
                                    [address.subscriberId]: {
                                      ...previous[address.subscriberId],
                                      [roll.id]: quantity,
                                    },
                                  }))
                                }
                              />
                            </div>
                          </td>
                        </tr>
                      </Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
              <OrderPrices
                lines={lines}
                deliveryPrice={deliveryPrice}
                discountPercent={discountPercent}
                gebuehr={nachbestellungGebuehr({
                  hasLines: lines.length > 0,
                  late: nachbestellungChargeIsLate({
                    savedLate: (histories[address.subscriberId] ?? address.versions).some((version) => Boolean(version.at && orderChangeIsLate(day, version.at))),
                    lateNow: nachbestellungLateNow,
                    unchangedSavedOrder:
                      (histories[address.subscriberId] ?? address.versions).length > 0 &&
                      !quantitiesDiffer(rolls, quantities[address.subscriberId] ?? {}, saved[address.subscriberId] ?? {}) &&
                      !slicesDiffer(rolls, slices[address.subscriberId] ?? {}, savedSlices[address.subscriberId] ?? {}),
                  }),
                  extraDay: false,
                  portalOrder: true,
                })}
                units={bakeriesInLines(
                  rolls.flatMap((roll) => {
                    const quantity = current[roll.id] ?? 0
                    if (quantity <= 0) return []
                    return [{ name: roll.name, article: roll.sku ?? "", quantity, bakery: roll.bakery }]
                  }),
                ).length}
              />
              <LieferscheinNote
                number={address.lieferscheinNumber}
                customerName={customerName}
                address={address.address}
                dayLabel={dayLabel}
                lines={lines}
                versions={history}
              />
            </section>
          )
        })}
      </div>
      {state?.ok ? (
        <p
          ref={notice}
          tabIndex={-1}
          role="status"
          className="rounded-xl bg-green-100 px-4 py-3 text-green-950 outline-none"
        >
          {state.changed
            ? `${hasLieferschein ? "Änderung" : "Bestellung"} gespeichert${savedAt ? ` um ${formatOrderClock(savedAt)} Uhr` : ""}. Wir liefern am ${dayLabel}: ${addressSummary(state)}.`
            : "Die Mengen sind unverändert."}
        </p>
      ) : null}
      {state && !state.ok ? (
        <p ref={notice} tabIndex={-1} role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-destructive outline-none">
          {state.error}
        </p>
      ) : null}
      {!orderOpen ? (
        <p className="rounded-xl bg-amber-100 px-4 py-3 text-amber-950">{closedMessage}</p>
      ) : null}
      {lockHint ? (
        <p className="rounded-xl bg-amber-100 px-4 py-3 text-amber-950">
          Der Lieferschein ist schon erstellt. Zum Ändern bitte „Lieferschein ändern“ tippen.
        </p>
      ) : null}
      <div ref={changeButton} data-tour="send">
        <Button
          type={review || !orderOpen || (armed && !editing) ? "button" : "submit"}
          size="lg"
          className={`h-12 w-full text-base ${lockHint ? "ring-2 ring-amber-500 ring-offset-2" : ""}`}
          disabled={pending || !orderOpen || (armed && !editing)}
          onClick={review && orderOpen ? beginChange : undefined}
        >
          {pending
            ? hasLieferschein
              ? "Wird gespeichert…"
              : "Wird gesendet…"
            : !orderOpen
              ? "Bestellung geschlossen"
              : editing || armed
                ? "Lieferschein speichern"
                : hasLieferschein
                  ? "Lieferschein ändern"
                  : "Bestellung senden"}
        </Button>
      </div>
    </form>
  )
}

function historyFor(address: AddressOrder, state: PortalOrderState) {
  const next = state?.ok ? state.addresses?.find((item) => item.subscriberId === address.subscriberId) : undefined
  const versions = next?.versions ?? address.versions
  if (versions.length > 0) return versions
  return []
}

function savedByAddress(addresses: AddressOrder[], state: PortalOrderState) {
  const next = new Map(state?.ok ? state.addresses?.map((item) => [item.subscriberId, item.saved]) : [])
  return Object.fromEntries(
    addresses.map((address) => [address.subscriberId, next.get(address.subscriberId) ?? address.saved]),
  )
}

function slicesByAddress(addresses: AddressOrder[], state: PortalOrderState) {
  const next = new Map(state?.ok ? state.addresses?.map((item) => [item.subscriberId, item.sliced]) : [])
  return Object.fromEntries(
    addresses.map((address) => [address.subscriberId, next.get(address.subscriberId) ?? address.sliced ?? {}]),
  )
}

function addressSummary(state: Extract<PortalOrderState, { ok: true }>) {
  const rows = state.addresses ?? []
  if (rows.length === 0) return `${state.pieces} Stück`
  return rows.map((row) => `${row.address}: ${row.pieces} Stück`).join(". ")
}

function quantitiesDiffer(rolls: Roll[], current: Record<string, number>, committed: Record<string, number>) {
  return rolls.some((roll) => (current[roll.id] ?? 0) !== (committed[roll.id] ?? 0))
}

function slicesDiffer(rolls: Roll[], current: Record<string, boolean>, committed: Record<string, boolean>) {
  return rolls.some((roll) => breadCanSlice(roll) && Boolean(current[roll.id]) !== Boolean(committed[roll.id]))
}

function SliceChoice({
  value,
  locked,
  onLocked,
  onChange,
}: {
  value: boolean
  locked: boolean
  onLocked: () => void
  onChange: (sliced: boolean) => void
}) {
  function choose(next: boolean) {
    if (locked) {
      onLocked()
      return
    }
    onChange(next)
  }

  return (
    <div className={`inline-flex gap-1 ${locked ? "opacity-60" : ""}`}>
      <button
        type="button"
        aria-pressed={!value}
        onClick={() => choose(false)}
        className={`h-7 rounded-md border px-2 text-xs font-medium ${value ? "bg-background" : "bg-primary text-primary-foreground"}`}
      >
        ganz
      </button>
      <button
        type="button"
        aria-pressed={value}
        onClick={() => choose(true)}
        className={`h-7 rounded-md border px-2 text-xs font-medium ${value ? "bg-primary text-primary-foreground" : "bg-background"}`}
      >
        geschnitten
      </button>
    </div>
  )
}

function QuantityStepper({
  name,
  label,
  value,
  locked,
  onLocked,
  onChange,
}: {
  name: string
  label: string
  value: number
  locked: boolean
  onLocked: () => void
  onChange: (quantity: number) => void
}) {
  function setQuantity(next: number) {
    if (locked) {
      onLocked()
      return
    }
    if (!Number.isInteger(next)) return
    onChange(Math.min(999, Math.max(0, next)))
  }

  return (
    <div className={`ml-auto flex items-center justify-end gap-2 ${locked ? "opacity-60" : ""}`}>
      <button
        type="button"
        aria-label={`${label} weniger`}
        disabled={!locked && value <= 0}
        onClick={() => setQuantity(value - 1)}
        className="size-14 shrink-0 rounded-xl border bg-background text-3xl leading-none disabled:opacity-40"
      >
        −
      </button>
      <input
        name={name}
        value={value === 0 ? "" : String(value)}
        inputMode="numeric"
        readOnly={locked}
        aria-label={`Menge ${label}`}
        onClick={() => {
          if (locked) onLocked()
        }}
        onChange={(event) => {
          const raw = event.target.value.trim()
          if (raw === "") {
            setQuantity(0)
            return
          }
          if (!/^\d{1,3}$/.test(raw)) return
          setQuantity(Number(raw))
        }}
        className="h-14 w-16 rounded-xl border bg-background text-center text-xl tabular-nums"
      />
      <button
        type="button"
        aria-label={`${label} mehr`}
        onClick={() => setQuantity(value + 1)}
        className="size-14 shrink-0 rounded-xl border bg-background text-3xl leading-none"
      >
        +
      </button>
    </div>
  )
}
