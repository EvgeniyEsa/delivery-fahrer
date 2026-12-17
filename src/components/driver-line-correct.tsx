"use client"

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react"
import { createPortal } from "react-dom"

import { saveDriverCorrection } from "@/app/driver/actions"
import { useDriverPhrase } from "@/components/driver-prefs"
import { buttonVariants } from "@/components/ui/button"
import {
  correctionToStore,
  forgetPendingCorrection,
  pendingCorrectionCount,
  readPendingCorrections,
  writePendingCorrection,
  type PendingCorrection,
} from "@/lib/driver-correction-device"
import type { DayCorrections, DriverCorrection } from "@/lib/driver-corrections"
import type { DriverBakery } from "@/lib/product-photos"
import { productSearchKey } from "@/lib/product-search"
import { cn } from "cn"

export type BakeryReplacementNames = Record<DriverBakery, string[]>

const EMPTY_NAMES: BakeryReplacementNames = { Heidbüchel: [], Moss: [], Kockartz: [] }

const CorrectionContext = createContext<{
  day: string
  rows: DayCorrections
  names: BakeryReplacementNames
  save: (stopId: string, itemKey: string, next: DriverCorrection | null) => void
} | null>(null)

export function DriverCorrectionScope({
  day,
  initial,
  names = EMPTY_NAMES,
  children,
}: {
  day: string
  initial: DayCorrections
  names?: BakeryReplacementNames
  children: ReactNode
}) {
  const [rows, setRows] = useState(initial)
  const stamp = JSON.stringify(initial)

  useEffect(() => {
    setRows(mergeCorrections(JSON.parse(stamp) as DayCorrections, readPendingCorrections(day)))
    void flushDriverCorrections(day)
  }, [day, stamp])

  function save(stopId: string, itemKey: string, next: DriverCorrection | null) {
    setRows((current) => putCorrection(current, stopId, itemKey, next))
    const pending: PendingCorrection = next
      ? { quantity: next.quantity, name: next.name, clear: false }
      : { quantity: 0, name: "", clear: true }
    writePendingCorrection(day, stopId, itemKey, pending)
    void flushDriverCorrections(day)
  }

  return (
    <CorrectionContext.Provider value={{ day, rows, names, save }}>{children}</CorrectionContext.Provider>
  )
}

let flushChain: Promise<unknown> = Promise.resolve()

export function flushDriverCorrections(day: string) {
  const run = flushChain.then(() => sendPendingCorrections(day), () => sendPendingCorrections(day))
  flushChain = run.then(
    () => undefined,
    () => undefined,
  )
  return run
}

async function sendPendingCorrections(day: string) {
  const pending = readPendingCorrections(day)
  for (const [stopId, items] of Object.entries(pending)) {
    for (const [itemKey, row] of Object.entries(items)) {
      try {
        const result = await saveDriverCorrection({
          day,
          stopId,
          itemKey,
          quantity: row.quantity,
          name: row.name,
          clear: row.clear,
        })
        if (result.ok) forgetPendingCorrection(day, stopId, itemKey)
      } catch {
        // The phone keeps the line until the server accepts it.
      }
    }
  }
  return pendingCorrectionCount(day)
}

export function useLineHold(onHold: (() => void) | null, onTap: (() => void) | null = null) {
  const blockClick = useRef(false)
  const onHoldRef = useRef(onHold)
  const onTapRef = useRef(onTap)
  onHoldRef.current = onHold
  onTapRef.current = onTap

  function onPointerDown(event: ReactPointerEvent<HTMLElement>) {
    if (!onHoldRef.current) return
    if (event.pointerType === "mouse" && event.button !== 0) return
    const startX = event.clientX
    const startY = event.clientY
    let moved = false
    let held = false
    const timer = window.setTimeout(() => {
      held = true
      blockClick.current = true
      onHoldRef.current?.()
      navigator.vibrate?.(15)
      cleanup()
    }, 2000)
    function move(next: globalThis.PointerEvent) {
      if (Math.abs(next.clientX - startX) > 10 || Math.abs(next.clientY - startY) > 10) {
        moved = true
        window.clearTimeout(timer)
        cleanup()
      }
    }
    function up() {
      window.clearTimeout(timer)
      const tap = !held && !moved
      cleanup()
      if (tap) onTapRef.current?.()
    }
    function cleanup() {
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", up)
      window.removeEventListener("pointercancel", up)
    }
    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", up)
    window.addEventListener("pointercancel", up)
  }

  function onClickCapture(event: MouseEvent<HTMLElement>) {
    if (!blockClick.current && !onTapRef.current) return
    event.preventDefault()
    event.stopPropagation()
    blockClick.current = false
  }

  function onContextMenu(event: MouseEvent<HTMLElement>) {
    if (onHoldRef.current) event.preventDefault()
  }

  return { onPointerDown, onClickCapture, onContextMenu }
}

export function LineCorrectText({
  stopId,
  itemKey,
  name,
  quantity,
  invoice = false,
  hold,
}: {
  stopId: string
  itemKey: string
  name: string
  quantity: number
  invoice?: boolean
  hold?: ReturnType<typeof useLineHold>
}) {
  const scope = useContext(CorrectionContext)
  const { t } = useDriverPhrase()
  const correction = scope?.rows[stopId]?.[itemKey]
  const removed = correction?.quantity === 0
  const shownName = correction?.name ? correction.name : name
  const shownQuantity = correction ? correction.quantity : quantity
  const quantityChanged = Boolean(correction) && shownQuantity !== quantity && !removed
  return (
    <>
      <span
        lang="de"
        dir="auto"
        {...hold}
        className={cn(
          "min-w-0 flex-1 break-words leading-snug",
          invoice ? "text-lg font-medium" : "text-xl font-semibold",
          "group-data-[hit=true]:group-data-[match=true]/line:text-neutral-950",
          hold && "[-webkit-touch-callout:none]",
        )}
      >
        <span className={cn(removed && "line-through decoration-2")}>{shownName}</span>
        {correction?.name ? (
          <span className="mt-0.5 block text-sm font-normal leading-snug no-underline opacity-80">
            {t("insteadOf", { name })}
          </span>
        ) : null}
        {removed ? (
          <span className="mt-0.5 block text-sm font-normal leading-snug no-underline">{t("removed")}</span>
        ) : null}
      </span>
      <span
        className={cn(
          "shrink-0 pl-1 font-semibold tabular-nums",
          invoice ? "text-lg" : "text-xl",
          "group-data-[hit=true]:group-data-[match=true]/line:text-neutral-950",
          removed && "line-through decoration-2",
        )}
      >
        × {shownQuantity}
        {quantityChanged ? (
          <span className="ml-2 font-normal line-through decoration-2 opacity-70">× {quantity}</span>
        ) : null}
      </span>
      {quantityChanged ? (
        <span
          className="basis-full rounded-md bg-white px-2 py-1.5 text-base font-black tracking-wide text-neutral-950 no-underline"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => event.stopPropagation()}
        >
          {t("insteadOf", { name: String(quantity) })}
        </span>
      ) : null}
    </>
  )
}

export function LineCorrectDialog({
  stopId,
  itemKey,
  name,
  quantity,
  bakery,
  onClose,
}: {
  stopId: string
  itemKey: string
  name: string
  quantity: number
  bakery: DriverBakery | ""
  onClose: () => void
}) {
  const scope = useContext(CorrectionContext)
  const { t } = useDriverPhrase()
  const current = scope?.rows[stopId]?.[itemKey]
  const [qty, setQty] = useState(String(current ? current.quantity : quantity))
  const [nextName, setNextName] = useState(current?.name ?? "")
  const query = productSearchKey(nextName)
  const suggestions =
    bakery === "" || query.length === 0
      ? []
      : (scope?.names[bakery] ?? [])
          .filter((item) => productSearchKey(item).includes(query))
          .slice(0, 8)
  const [armed, setArmed] = useState(false)
  const parsed = Number(qty)
  const ready = qty !== "" && Number.isInteger(parsed) && parsed >= 0 && parsed <= 999

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose()
    }
    function arm() {
      setArmed(true)
    }
    const armTimer = window.setTimeout(arm, 400)
    window.addEventListener("keydown", onKey)
    window.addEventListener("pointerup", arm)
    window.addEventListener("pointercancel", arm)
    return () => {
      window.clearTimeout(armTimer)
      window.removeEventListener("keydown", onKey)
      window.removeEventListener("pointerup", arm)
      window.removeEventListener("pointercancel", arm)
    }
  }, [onClose])

  if (typeof document === "undefined") return null

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto bg-black/50 px-3 pt-10 pb-8">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="line-correct-title"
        className={cn(
          "w-full max-w-lg rounded-2xl bg-card p-4 text-card-foreground shadow-lg",
          !armed && "pointer-events-none",
        )}
      >
        <p id="line-correct-title" className="text-lg font-semibold">
          {t("editProduct")}
        </p>
        <p lang="de" dir="auto" className="mt-1 text-sm text-muted-foreground">
          {name}
        </p>
        <label className="mt-4 flex flex-col gap-1 text-sm">
          {t("correctQuantity")}
          <input
            inputMode="numeric"
            autoComplete="off"
            value={qty}
            onChange={(event) => setQty(event.target.value.replace(/\D/g, "").slice(0, 3))}
            className="h-12 rounded-md border bg-background px-3 text-base tabular-nums"
          />
        </label>
        <label className="mt-3 flex flex-col gap-1 text-sm">
          {t("correctName")}
          <input
            value={nextName}
            autoComplete="off"
            aria-autocomplete="list"
            aria-controls="line-correct-suggestions"
            lang="de"
            dir="auto"
            maxLength={80}
            placeholder={name}
            onChange={(event) => setNextName(event.target.value)}
            className="h-12 rounded-md border bg-background px-3 text-base"
          />
          {suggestions.length > 0 ? (
            <ul id="line-correct-suggestions" className="overflow-hidden rounded-md border bg-background">
              {suggestions.map((item) => (
                <li key={item}>
                  <button
                    type="button"
                    lang="de"
                    dir="auto"
                    className="h-11 w-full px-3 text-left text-base"
                    onClick={() => setNextName(item)}
                  >
                    {item}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </label>
        <p className="mt-3 text-sm text-muted-foreground">{t("correctHint")}</p>
        <button
          type="button"
          className={cn(buttonVariants({ size: "lg" }), "mt-4 h-12 w-full text-base")}
          disabled={!ready || !scope}
          onClick={() => {
            if (!scope || !ready) return
            scope.save(stopId, itemKey, correctionToStore(name, quantity, parsed, nextName))
            onClose()
          }}
        >
          {t("save")}
        </button>
        <button
          type="button"
          className={cn(buttonVariants({ size: "lg", variant: "outline" }), "mt-2 h-12 w-full text-base")}
          onClick={onClose}
        >
          {t("cancel")}
        </button>
      </div>
    </div>,
    document.body,
  )
}

function mergeCorrections(
  initial: DayCorrections,
  pending: ReturnType<typeof readPendingCorrections>,
): DayCorrections {
  const rows: DayCorrections = {}
  for (const [stopId, items] of Object.entries(initial)) rows[stopId] = { ...items }
  for (const [stopId, items] of Object.entries(pending)) {
    const stop = { ...(rows[stopId] ?? {}) }
    for (const [itemKey, row] of Object.entries(items)) {
      if (row.clear) delete stop[itemKey]
      else stop[itemKey] = { quantity: row.quantity, name: row.name }
    }
    if (Object.keys(stop).length === 0) delete rows[stopId]
    else rows[stopId] = stop
  }
  return rows
}

function putCorrection(
  current: DayCorrections,
  stopId: string,
  itemKey: string,
  next: DriverCorrection | null,
): DayCorrections {
  const rows: DayCorrections = {}
  for (const [id, items] of Object.entries(current)) rows[id] = { ...items }
  const stop = { ...(rows[stopId] ?? {}) }
  if (!next) delete stop[itemKey]
  else stop[itemKey] = next
  if (Object.keys(stop).length === 0) delete rows[stopId]
  else rows[stopId] = stop
  return rows
}
