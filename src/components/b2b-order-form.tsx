"use client"

import { Fragment, useActionState, useEffect, useRef, useState } from "react"

import { submitB2bOrder, type PortalOrderState } from "@/app/order/[token]/actions"
import { remainingWeekdayLabel } from "@/lib/abo-weekday-repeat"
import { isBioBrotchen } from "@/lib/portal-bio-brotchen"
import { PORTAL_TOUR_REPEAT_CLOSE, PORTAL_TOUR_REPEAT_OPEN } from "@/lib/portal-tour"
import { useAboRepeat } from "@/components/abo-repeat"
import { LieferscheinNote, type SlipChange } from "@/components/lieferschein-note"
import { DriverPhoto } from "@/components/driver-photo"
import { Button } from "@/components/ui/button"
import { bakeriesInButtonOrder, bakeriesInLines, breadCanSlice, lineBakery, lineMatchesRoll, orderedBreadName } from "@/lib/delivery-bakeries"
import { slicedBreadPrice } from "@/lib/bread-slice-price"
import { formatEuro } from "@/lib/invoice-math"
import { OrderPrices } from "@/components/order-prices"
import { formatOrderClock, orderChangeIsLate, splitPrintedOrder, type OrderVersion } from "@/lib/order-changes"
import { nachbestellungChargeIsLate, nachbestellungGebuehr } from "@/lib/nachbestellung-fee"

type Roll = {
  id: string
  name: string
  image: string
  group: string
  price: number | null
  note?: string
  sku?: string
  bakery?: string
}

export function B2bOrderForm({
  token,
  rolls,
  saved,
  sliced: savedSlices = {},
  customerName,
  address,
  dayLabel,
  lieferscheinNumber,
  versions,
  day,
  orderOpen,
  closedMessage,
  separateAdditions = false,
  driverChanges = [],
  deliveryPrice = null,
  discountPercent = 0,
  standingDelivery = true,
  portalOrder = false,
  nachbestellungLateNow = false,
  closedBakeries = [],
  closedMessages = {},
  initialBakery = "",
  keepBakery = false,
  submitAction = submitB2bOrder,
  repeatOrder = false,
}: {
  token: string
  rolls: Roll[]
  saved: Record<string, number>
  sliced?: Record<string, boolean>
  customerName: string
  address: string
  dayLabel: string
  lieferscheinNumber: string | null
  versions: OrderVersion[]
  day: string
  orderOpen: boolean
  closedMessage: string
  separateAdditions?: boolean
  driverChanges?: SlipChange[]
  deliveryPrice?: number | null
  discountPercent?: number
  standingDelivery?: boolean
  portalOrder?: boolean
  nachbestellungLateNow?: boolean
  closedBakeries?: string[]
  closedMessages?: Record<string, string>
  initialBakery?: string
  keepBakery?: boolean
  submitAction?: typeof submitB2bOrder
  repeatOrder?: boolean
}) {
  const [state, action, pending] = useActionState(submitAction, null)
  const repeat = useAboRepeat()
  const [quantities, setQuantities] = useState(saved)
  const [sliced, setSliced] = useState(savedSlices)
  const bakeries = bakeriesInButtonOrder(rolls.flatMap((roll) => (roll.bakery ? [roll.bakery] : [])))
  const [bakery, setBakery] = useState(bakeries.includes(initialBakery) ? initialBakery : bakeries[0] ?? "")
  const visible = bakery ? rolls.filter((roll) => roll.bakery === bakery) : rolls
  const closed = new Set(closedBakeries)
  const deliveryCount = bakeriesInLines(
    rolls.flatMap((roll) => {
      const quantity = quantities[roll.id] ?? 0
      if (quantity <= 0) return []
      return [{ name: roll.name, article: roll.sku ?? "", quantity, bakery: roll.bakery }]
    }),
  ).length
  const lines = rolls.flatMap((roll) => {
    const quantity = quantities[roll.id] ?? 0
    if (quantity <= 0) return []
    const name = orderedBreadName(roll.name, roll.group, Boolean(sliced[roll.id]), roll.bakery)
    const bakery = lineBakery({ name, article: roll.sku, bakery: roll.bakery })
    return [{ name, quantity, unitPrice: slicedBreadPrice(roll.price, name), bakery: bakery || undefined }]
  })
  const history = state?.ok ? state.versions : versions
  const savedAt = history.at(-1)?.at
  const hasLieferschein = history.length > 0
  const committed = committedQuantities(rolls, state, saved)
  const committedCuts = committedSlices(rolls, state, savedSlices)
  const editing =
    hasLieferschein &&
    (quantitiesDiffer(rolls, quantities, committed) || slicesDiffer(rolls, sliced, committedCuts))
  const split =
    separateAdditions && history.length > 0
      ? splitPrintedOrder(
          day,
          editing ? [...history, { at: new Date().toISOString(), lines }] : history,
        )
      : null
  const noteLines = split
    ? split.main.map((line) => {
        const bakery = lineBakery(line)
        return { name: line.name, quantity: line.quantity, unitPrice: null, bakery: bakery || undefined }
      })
    : lines
  const extras =
    split && split.additions.length > 0
      ? [{
          title: "Nachbestellung",
          lines: split.additions.map((line) => {
            const bakery = lineBakery(line)
            return { name: line.name, quantity: line.quantity, bakery: bakery || undefined }
          }),
        }]
      : []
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

  useEffect(() => {
    if (state?.ok) {
      setArmed(false)
      repeat?.cancel()
    }
  }, [state, repeat])

  useEffect(() => {
    if (!repeatOrder || !repeat) return
    const openChoices = () => repeat.showChoices()
    const closeChoices = () => repeat.cancel()
    window.addEventListener(PORTAL_TOUR_REPEAT_OPEN, openChoices)
    window.addEventListener(PORTAL_TOUR_REPEAT_CLOSE, closeChoices)
    return () => {
      window.removeEventListener(PORTAL_TOUR_REPEAT_OPEN, openChoices)
      window.removeEventListener(PORTAL_TOUR_REPEAT_CLOSE, closeChoices)
    }
  }, [repeatOrder, repeat])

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

  function chooseBakery(name: string) {
    setBakery(name)
    if (!keepBakery) return
    const params = new URLSearchParams(window.location.search)
    params.set("bakery", name)
    if (day) params.set("date", day)
    window.history.replaceState(null, "", `${window.location.pathname}?${params}`)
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

  function beginChange() {
    setArmed(true)
    setLockHint(false)
    orderList.current?.scrollIntoView({ behavior: "smooth", block: "start" })
  }

  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="day" value={day} />
      {(repeat?.repeats ?? []).map((date) => (
        <input key={date} type="hidden" name="repeat" value={date} />
      ))}
      {rolls
        .filter((roll) => bakery && roll.bakery !== bakery)
        .map((roll) => (
          <input key={roll.id} type="hidden" name={`qty-${roll.id}`} value={quantities[roll.id] ?? 0} />
        ))}
      {rolls
        .filter((roll) => breadCanSlice(roll))
        .map((roll) => (
          <input key={`slice-${roll.id}`} type="hidden" name={`slice-${roll.id}`} value={sliced[roll.id] ? "1" : ""} />
        ))}
      {bakeries.length > 1 ? (
        <div data-tour="bakery" className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {bakeries.map((name) => (
            <button
              key={name}
              type="button"
              onClick={() => chooseBakery(name)}
              className={`min-h-11 rounded-xl border px-3 text-sm font-medium ${bakery === name ? "bg-primary text-primary-foreground" : "bg-background"}`}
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
      <div ref={orderList} data-tour="quantity" className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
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
                              <span className="text-sm tabular-nums text-muted-foreground">
                                {formatEuro(slicedBreadPrice(roll.price, orderedBreadName(roll.name, roll.group, Boolean(sliced[roll.id]), roll.bakery)) ?? roll.price)}
                              </span>
                            ) : null}
                          </span>
                        </div>
                        {breadCanSlice(roll) ? (
                          <SliceChoice
                            value={Boolean(sliced[roll.id])}
                            locked={locked || closed.has(roll.bakery ?? "")}
                            onLocked={() => {
                              if (closed.has(roll.bakery ?? "")) {
                                showClosedRule()
                                return
                              }
                              askBeforeChange()
                            }}
                            onChange={(next) => setSliced((current) => ({ ...current, [roll.id]: next }))}
                          />
                        ) : null}
                      </div>
                      <QuantityStepper
                        name={`qty-${roll.id}`}
                        label={roll.name}
                        value={quantities[roll.id] ?? 0}
                        locked={locked || closed.has(roll.bakery ?? "")}
                        onLocked={() => {
                          if (closed.has(roll.bakery ?? "")) {
                            showClosedRule()
                            return
                          }
                          askBeforeChange()
                        }}
                        onChange={(quantity) =>
                          setQuantities((current) => ({ ...current, [roll.id]: quantity }))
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
        units={deliveryCount}
        discountPercent={discountPercent}
        gebuehr={nachbestellungGebuehr({
          hasLines: lines.length > 0,
          late: nachbestellungChargeIsLate({
            savedLate: history.some((version) => Boolean(version.at && orderChangeIsLate(day, version.at))),
            lateNow: nachbestellungLateNow,
            unchangedSavedOrder: hasLieferschein && !editing,
          }),
          extraDay: !standingDelivery,
          portalOrder,
        })}
      />
      {state?.ok ? (
        <p
          ref={notice}
          tabIndex={-1}
          role="status"
          className="rounded-xl bg-green-100 px-4 py-3 text-green-950 outline-none"
        >
          {state.changed
            ? `${history.length > 1 ? "Änderung" : "Bestellung"} gespeichert${savedAt ? ` um ${formatOrderClock(savedAt)} Uhr` : ""}. ${deliverySentence(dayLabel, state.savedDays)}: ${state.pieces} Stück.`
            : "Die Mengen sind unverändert."}
        </p>
      ) : null}
      {state && !state.ok ? (
        <p ref={notice} tabIndex={-1} role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-destructive outline-none">
          {state.error}
        </p>
      ) : null}
      <LieferscheinNote
        number={lieferscheinNumber}
        customerName={customerName}
        address={address}
        dayLabel={dayLabel}
        lines={noteLines}
        extras={extras}
        changes={driverChanges}
        versions={history}
      />
      {!orderOpen ? (
        <p className="rounded-xl bg-amber-100 px-4 py-3 text-amber-950">
          {closedMessage}
        </p>
      ) : null}
      {lockHint ? (
        <p className="rounded-xl bg-amber-100 px-4 py-3 text-amber-950">
          Der Lieferschein ist schon erstellt. Zum Ändern bitte „Lieferschein ändern“ tippen.
        </p>
      ) : null}
      {repeatOrder && repeat?.picking ? (
        <div className="fixed inset-x-0 bottom-0 z-50 border-t bg-card px-4 py-4 shadow-lg">
          <div className="mx-auto flex w-full max-w-2xl flex-col gap-3">
            <p className="text-lg font-semibold">Nur diesen Tag oder alle weiteren gleichen Wochentage?</p>
            <p className="text-sm text-muted-foreground">
              Dieselbe Menge bleibt nur an diesem Tag oder geht auf alle weiteren gleichen Wochentage.
            </p>
            <div data-tour="repeat" className="flex flex-col gap-3">
            <Button type="submit" name="scope" value="one" size="lg" className="h-12 w-full text-base" disabled={pending}>
              Nur diesen Tag speichern
            </Button>
            <Button type="submit" name="scope" value="weekday" variant="outline" size="lg" className="h-12 w-full text-base" disabled={pending}>
              {remainingWeekdayLabel(day)}
            </Button>
            </div>
            {repeat.repeats.length > 0 ? (
              <Button type="submit" name="scope" value="all" variant="outline" size="lg" className="h-12 w-full text-base" disabled={pending}>
                {repeat.repeats.length === 1
                  ? "An dem gewählten Tag speichern"
                  : `An ${repeat.repeats.length} gewählten Tagen speichern`}
              </Button>
            ) : null}
            <button type="button" className="h-11 text-sm text-muted-foreground" onClick={() => repeat.cancel()}>
              Zurück zur Bestellung
            </button>
          </div>
        </div>
      ) : null}
      <div ref={changeButton} data-tour="send">
      <Button
        type={review || !orderOpen || (armed && !editing) || (repeatOrder && repeat?.picking) ? "button" : "submit"}
        size="lg"
        className={`h-12 w-full text-base ${lockHint ? "ring-2 ring-amber-500 ring-offset-2" : ""}`}
        disabled={pending || !orderOpen || (armed && !editing) || Boolean(repeatOrder && repeat?.picking)}
        onClick={(event) => {
          if (review && orderOpen) {
            beginChange()
            return
          }
          if (repeatOrder && repeat && !repeat.picking && orderOpen) {
            event.preventDefault()
            repeat.begin()
          }
        }}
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

function deliverySentence(dayLabel: string, days: string[] | undefined) {
  if (!days || days.length <= 1) return `Wir liefern am ${dayLabel}`
  return `Wir liefern an ${days.length} Tagen, beginnend mit ${dayLabel}`
}

function committedQuantities(rolls: Roll[], state: PortalOrderState, saved: Record<string, number>) {
  if (!state?.ok) return saved
  const remaining = state.lines.map((line) => ({ name: line.name, quantity: line.quantity }))
  const committed: Record<string, number> = {}
  for (const roll of rolls) {
    const index = remaining.findIndex((line) => lineMatchesRoll(line.name, roll.name))
    committed[roll.id] = index === -1 ? 0 : (remaining.splice(index, 1)[0]?.quantity ?? 0)
  }
  return committed
}

function quantitiesDiffer(rolls: Roll[], current: Record<string, number>, committed: Record<string, number>) {
  return rolls.some((roll) => (current[roll.id] ?? 0) !== (committed[roll.id] ?? 0))
}

function committedSlices(rolls: Roll[], state: PortalOrderState, saved: Record<string, boolean>) {
  if (!state?.ok) return saved
  const remaining = state.lines.map((line) => line.name)
  const slices: Record<string, boolean> = {}
  for (const roll of rolls) {
    if (!breadCanSlice(roll)) continue
    const index = remaining.findIndex((name) => lineMatchesRoll(name, roll.name))
    if (index === -1) continue
    const name = remaining.splice(index, 1)[0] ?? ""
    if (/\bgeschnitten\b/i.test(name)) slices[roll.id] = true
  }
  return slices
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
