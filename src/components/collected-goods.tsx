"use client"

import { createContext, useContext, useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react"

import { deliveredStopIds } from "@/app/driver/actions"
import { paintLocalDelivery } from "@/components/confirm-stop-button"
import { ConfirmStopButton } from "@/components/confirm-stop-button"
import { LineCorrectDialog, LineCorrectText, useLineHold } from "@/components/driver-line-correct"
import { revealStop } from "@/components/stable-details"
import { buttonVariants } from "@/components/ui/button"
import { ARRIVED_METERS, confirmAllowed } from "@/lib/arrived"
import {
  activePickupBakery,
  bakeryKeysTaken,
  bakeryPickupReady,
  eggKeysTaken,
  stopFullyCollected,
  stopReadyForGo,
} from "@/lib/bakery-pickup"
import { isEggName } from "@/lib/product-article"
import { confirmArrivalLabel } from "@/lib/confirm-arrival"
import { collectBakeryStart } from "@/lib/driver-collect-start"
import { customerStopButton } from "@/lib/driver-action"
import { osrmDrivingRoutes } from "@/lib/osrm"
import { rankRoutesByDistance } from "@/lib/route-choice"
import { formatRouteArrival } from "@/lib/route-eta"
import { driverCustomerDeliveryStarted } from "@/lib/driver-stop-map-visible"
import { BAKERY_COLOR, type DriverBakery } from "@/lib/product-photos"
import { readAcknowledged, readDeliveries, readPicks, readScreen, readTourScroll, rememberScreen, screenHeld, writePicks } from "@/lib/tour-device"
import {
  customerOnTheWay,
  earlierCustomerDelivered,
  nextLeg,
  stopToOpen,
  stopToRestore,
  type LegStop,
} from "@/lib/tour-leg"
import { cn } from "cn"
import { useDriverPhrase } from "@/components/driver-prefs"
import { useStopGoodsOpen } from "@/components/driver-stop-goods"
import { driverDayStarted } from "@/components/driver-morning"
type Pending = Record<DriverBakery, string[]>

const BAKERIES: DriverBakery[] = ["Heidbüchel", "Moss", "Kockartz"]

type Packed = Record<string, DriverBakery[]>

const CollectedGoodsContext = createContext<{
  isPacked: (stopId: string, bakery: DriverBakery) => boolean
  toggle: (stopId: string, bakeries: DriverBakery[]) => void
  ready: (bakery: DriverBakery) => boolean
  left: (bakery: DriverBakery) => number
  packing: DriverBakery | null
  begin: (bakery: DriverBakery) => void
  nextId: (bakery: DriverBakery, afterId?: string) => string | null
  isTaken: (stopId: string, itemKey: string) => boolean
  toggleItem: (stopId: string, itemKey: string) => void
  onRoad: boolean
  collecting: boolean
  delivering: boolean
  handedOffBefore: (stopId: string) => boolean
  near: (latitude: number | null, longitude: number | null) => boolean
  metersTo: (latitude: number | null, longitude: number | null) => number | null
  here: { latitude: number; longitude: number } | null
  onPhotographed: (bakery: DriverBakery) => void
  isPhotographed: (bakery: DriverBakery) => boolean
  legId: string | null
} | null>(null)

let screenDay = ""

export function CollectedGoods({
  day,
  pending,
  photographed,
  route,
  children,
}: {
  day: string
  pending: Pending
  photographed: DriverBakery[]
  route: LegStop[]
  children: ReactNode
}) {
  screenDay = day
  try {
    sessionStorage.setItem("driver-screen-day", day)
  } catch {
    // The open card is remembered on the next client render.
  }
  const [packed, setPacked] = useState<Packed | null>(null)
  const [offline, setOffline] = useState(false)
  const [packing, setPacking] = useState<DriverBakery | null>(null)
  const [taken, setTaken] = useState<Record<string, string[]>>({})
  const [photos, setPhotos] = useState<Set<DriverBakery>>(() => new Set(photographed))
  const [legId, setLegId] = useState<string | null>(null)
  const [here, setHere] = useState<{ latitude: number; longitude: number } | null>(null)
  const [marked, setMarked] = useState<ReadonlySet<string>>(new Set())
  const [locationBlocked, setLocationBlocked] = useState(false)
  const wakeHold = useRef(false)
  const [deliveryTick, setDeliveryTick] = useState(0)
  const packingRef = useRef<DriverBakery | null>(null)
  const packedRef = useRef<Packed | null>(null)
  const photosRef = useRef<Set<DriverBakery>>(new Set(photographed))
  const routeRef = useRef(route)
  const pendingRef = useRef(pending)
  const openedAt = useRef<string | null>(null)
  routeRef.current = route
  pendingRef.current = pending

  const packedOnRoad = roadOpen(pending, packed, photos)
  void deliveryTick
  const localDone = typeof window === "undefined" ? {} : readDeliveries(day)
  const delivering = driverCustomerDeliveryStarted(
    route.map((stop) => ({
      pickup: stop.pickup,
      done:
        stop.done ||
        marked.has(stop.id) ||
        Boolean(localDone[stop.id]) ||
        (typeof document !== "undefined" && stopDelivered(stop.id)),
    })),
  )
  const onRoad = packedOnRoad || delivering

  useEffect(() => {
    const picks = readPicks(day)
    packingRef.current = picks.packing
    setPacking(picks.packing)
    setTaken(picks.taken)
    const stored = readPacked(day)
    packedRef.current = stored
    setPacked(stored)
  }, [day])

  const picturedKey = photographed.join("|")

  useEffect(() => {
    setPhotos((current) => {
      const next = new Set(current)
      for (const bakery of picturedKey.split("|")) {
        if (!isBakery(bakery)) continue
        next.add(bakery)
      }
      photosRef.current = next
      return next
    })
  }, [picturedKey])

  useEffect(() => {
    packedRef.current = packed
  }, [packed])

  useEffect(() => {
    const bump = () => setDeliveryTick((tick) => tick + 1)
    window.addEventListener("tour-queue", bump)
    return () => window.removeEventListener("tour-queue", bump)
  }, [])

  useEffect(() => {
    if (!navigator.geolocation) {
      setLocationBlocked(true)
      return
    }
    const options: PositionOptions = { enableHighAccuracy: true, maximumAge: 1000, timeout: 10000 }
    const apply = (position: GeolocationPosition) => {
      setHere({ latitude: position.coords.latitude, longitude: position.coords.longitude })
    }
    const fail = (error: GeolocationPositionError) => {
      if (error.code === error.PERMISSION_DENIED) setLocationBlocked(true)
    }
    let watch = 0
    const start = () => {
      if (watch) return
      watch = navigator.geolocation.watchPosition(apply, fail, options)
    }
    const stop = () => {
      if (!watch) return
      navigator.geolocation.clearWatch(watch)
      watch = 0
    }
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        start()
        return
      }
      wakeHold.current = true
      stop()
    }
    if (document.visibilityState === "visible") start()
    document.addEventListener("visibilitychange", onVisible)
    return () => {
      stop()
      document.removeEventListener("visibilitychange", onVisible)
    }
  }, [])

  function begin(bakery: DriverBakery) {
    packingRef.current = bakery
    setPacking(bakery)
    writePicks(day, { packing: bakery, taken: readPicks(day).taken })
  }

  function toggle(stopId: string, bakeries: DriverBakery[]) {
    setPacked((current) => {
      const base = current ?? readPacked(day)
      const have = new Set(base[stopId] ?? [])
      if (bakeries.every((bakery) => have.has(bakery))) {
        for (const bakery of bakeries) have.delete(bakery)
      } else {
        for (const bakery of bakeries) have.add(bakery)
      }
      const next = { ...base }
      if (have.size === 0) delete next[stopId]
      else next[stopId] = BAKERIES.filter((bakery) => have.has(bakery))
      writePacked(day, next)
      return next
    })
  }

  function isPacked(stopId: string, bakery: DriverBakery) {
    return (packed?.[stopId] ?? []).includes(bakery)
  }

  function nextId(bakery: DriverBakery, afterId?: string) {
    const list = pending[bakery]
    const source = packed ?? readPacked(day)
    const done = (id: string) => id === afterId || (source[id] ?? []).includes(bakery)
    const start = afterId ? list.indexOf(afterId) + 1 : 0
    if (afterId && start === 0) return null
    return list.slice(Math.max(0, start)).find((id) => !done(id)) ?? null
  }

  function rememberLeg(id: string | null) {
    setLegId(id)
    const key = `tour-leg:${day}`
    if (!id) sessionStorage.removeItem(key)
    else sessionStorage.setItem(key, id)
  }

  useEffect(() => {
    const mark = () => setOffline(navigator.onLine === false || screenHeld())
    const held = () => setOffline(true)
    const live = () => setOffline(navigator.onLine === false)
    mark()
    window.addEventListener("offline", mark)
    window.addEventListener("online", mark)
    window.addEventListener("driver-hold", held)
    window.addEventListener("driver-live", live)
    return () => {
      window.removeEventListener("offline", mark)
      window.removeEventListener("online", mark)
      window.removeEventListener("driver-hold", held)
      window.removeEventListener("driver-live", live)
    }
  }, [])

  useEffect(() => {
    let stop = false
    const ids = route.map((item) => item.id)
    async function pull() {
      try {
        const rows = await deliveredStopIds(day, ids)
        if (stop) return
        for (const row of rows) {
          const card = document.querySelector(`details[data-stop-id="${CSS.escape(row.id)}"]`)
          if (card instanceof HTMLDetailsElement && !stopCardDone(card)) {
            paintLocalDelivery(card, row.at)
          }
        }
        setMarked((current) => {
          if (current.size === rows.length && rows.every((row) => current.has(row.id))) return current
          return new Set(rows.map((row) => row.id))
        })
      } catch {
        // The page keeps the stops it already rendered.
      }
    }
    void pull()
    const timer = window.setInterval(() => void pull(), 15000)
    return () => {
      stop = true
      window.clearInterval(timer)
    }
  }, [day, route])

  useEffect(() => {
    if (packed === null) return
    const waking = wakeHold.current && document.visibilityState === "visible"
    if (waking) wakeHold.current = false
    const stay = offline || screenHeld() || navigator.onLine === false
    if (stay && openedAt.current === "offline" && !waking) return
    if (!stay && !driverDayStarted(day)) return
    const openNow = document.querySelector("details[data-stop-id][open]")
    const openFromDom = openNow instanceof HTMLDetailsElement ? openNow.dataset.stopId || null : null
    const localDone = new Set([...Object.keys(readDeliveries(day)), ...readAcknowledged(day)])
    const stops = route.map((stop) => ({
      ...stop,
      done: stop.done || marked.has(stop.id) || localDone.has(stop.id) || stopDelivered(stop.id),
    }))
    const savedId = readScreen(day)
    const targetId = openFromDom
      ? stopToOpen({ stops, openId: openFromDom, here, hold: stay })
      : stopToRestore({ stops, savedId })
    openedAt.current = stay ? "offline" : "live"
    if (!targetId) {
      if (openNow instanceof HTMLDetailsElement) openNow.open = false
      return
    }
    if (targetId === openFromDom) return
    const target = stops.find((stop) => stop.id === targetId)
    if (!target) return
    const opened = target.pickup ? openPickup(target.pickup) : openStop(target.id)
    if (!opened) return
    rememberLeg(target.pickup ? null : target.id)
    if (!openFromDom && savedId === targetId) {
      const savedScroll = readTourScroll(day)
      if (savedScroll > 0) window.scrollTo(0, savedScroll)
    }
  }, [here, offline, packed, route, day, marked])

  return (
    <CollectedGoodsContext.Provider
      value={{
        isPacked,
        toggle,
        ready: (bakery) => bakeryPickupReady(pending[bakery], packed, bakery),
        left: (bakery) => pending[bakery].filter((id) => !(packed?.[id] ?? []).includes(bakery)).length,
        packing,
        begin,
        nextId,
        isTaken: (stopId, itemKey) => (taken[stopId] ?? []).includes(itemKey),
        onRoad,
        collecting: packed !== null && !onRoad,
        delivering,
        handedOffBefore(stopId) {
          void deliveryTick
          const local = new Set(Object.keys(readDeliveries(day)))
          if (earlierCustomerDelivered(route, stopId, local)) return true
          const index = route.findIndex((stop) => stop.id === stopId)
          if (index <= 0) return false
          return route.slice(0, index).some((stop) => !stop.pickup && stopDelivered(stop.id))
        },
        isPhotographed: (bakery) => photos.has(bakery),
        legId,
        metersTo(latitude, longitude) {
          if (locationBlocked) return null
          if (latitude == null || longitude == null || !here) return null
          return distanceMeters(here.latitude, here.longitude, latitude, longitude)
        },
        here,
        near(latitude, longitude) {
          const meters = this.metersTo(latitude, longitude)
          return confirmAllowed({ meters, radius: ARRIVED_METERS, located: meters != null })
        },
        onPhotographed(bakery) {
          const pictured = new Set(photosRef.current)
          pictured.add(bakery)
          photosRef.current = pictured
          setPhotos(pictured)
          const next = nextOpenLeg(routeRef.current, bakery)
          rememberLeg(next?.id ?? null)
          if (!next) {
            openFirstCustomer()
            return
          }
          if (next.pickup) openPickup(next.pickup)
          else openStop(next.id)
        },
        toggleItem(stopId, itemKey) {
          setTaken((current) => {
            const have = new Set(current[stopId] ?? [])
            if (have.has(itemKey)) have.delete(itemKey)
            else have.add(itemKey)
            const next = { ...current }
            if (have.size === 0) delete next[stopId]
            else next[stopId] = [...have]
            writePicks(day, { packing: packingRef.current, taken: next })
            return next
          })
        },
      }}
    >
      {children}
    </CollectedGoodsContext.Provider>
  )
}

export function CollectGoodsButton({
  stopId,
  bakeries,
  itemKeys,
}: {
  stopId: string
  bakeries: DriverBakery[]
  itemKeys: string[]
}) {
  const collected = useContext(CollectedGoodsContext)
  const { t } = useDriverPhrase()
  if (!collected) return null
  const packedHere = bakeries.filter((bakery) => collected.isPacked(stopId, bakery))
  const bakery = activePickupBakery(bakeries, collected.packing, packedHere)
  const takenHere = itemKeys.filter((key) => collected.isTaken(stopId, key))
  const marked = bakery != null && collected.isPacked(stopId, bakery)
  const gathered = bakery != null && bakeryKeysTaken(itemKeys, bakery, takenHere) && eggKeysTaken(itemKeys, takenHere)
  const done = stopFullyCollected(bakeries, packedHere, itemKeys, takenHere)
  const ready = !marked && gathered
  return (
    <button
      type="button"
      aria-pressed={done}
      disabled={!ready}
      className={cn(
        "inline-flex h-14 w-full items-center justify-center rounded-lg text-lg font-semibold",
        done
          ? "bg-green-800 text-white"
          : ready
            ? "bg-green-600 text-white shadow-md"
            : "bg-neutral-200 text-neutral-400",
      )}
      onClick={(event) => {
        if (!ready || !bakery) return
        collected.begin(bakery)
        collected.toggle(stopId, [bakery])
        const details = event.currentTarget.closest("details")
        if (!(details instanceof HTMLDetailsElement)) return
        if (!bakery) {
          openNextCard(details)
          return
        }
        const id = collected.nextId(bakery, stopId)
        if (id) openStop(id)
        else {
          details.open = false
          openPickup(bakery)
        }
      }}
    >
      {done || marked ? t("goodsTaken") : t("goodsTake")}
    </button>
  )
}

export function PackingStart() {
  const collected = useContext(CollectedGoodsContext)
  const { t } = useDriverPhrase()
  const [choice, setChoice] = useState<DriverBakery | null>(null)
  if (!collected) return null
  const selected = choice ?? collected.packing
  const open = BAKERIES.filter((bakery) => collected.left(bakery) > 0)
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2 text-xs text-neutral-950">
        {BAKERIES.map((bakery) => {
          const available = collected.left(bakery) > 0
          const active = selected === bakery
          return (
            <button
              key={bakery}
              type="button"
              aria-pressed={active}
              disabled={!available}
              className={cn(
                "rounded-full px-2.5 py-1",
                BAKERY_COLOR[bakery],
                active && "ring-2 ring-neutral-950",
                !available && "opacity-40",
              )}
              onClick={() => {
                setChoice(bakery)
                if (collected.left(bakery) === 0) return
                collected.begin(bakery)
                const plan = collectBakeryStart({ bakery, firstCustomerId: collected.nextId(bakery) })
                if (plan.openId) openStop(plan.openId)
                else if (isBakery(plan.openBakery)) openPickup(plan.openBakery)
              }}
            >
              {bakery}
            </button>
          )
        })}
      </div>
      {open.length > 0 ? (
        <button
          type="button"
          className={cn(buttonVariants({ size: "lg" }), "h-12 w-full text-base")}
          disabled={!selected || collected.left(selected) === 0}
          onClick={() => {
            if (!selected || collected.left(selected) === 0) return
            collected.begin(selected)
            const plan = collectBakeryStart({ bakery: selected, firstCustomerId: collected.nextId(selected) })
            if (plan.openId) openStop(plan.openId)
            else if (isBakery(plan.openBakery)) openPickup(plan.openBakery)
          }}
        >
          {t("startPacking")}
        </button>
      ) : null}
    </div>
  )
}

function openStop(stopId: string) {
  const card = document.querySelector(`details[data-stop-id="${CSS.escape(stopId)}"]`)
  if (!(card instanceof HTMLDetailsElement)) return false
  rememberScreen(screenDay, stopId)
  revealStop(card)
  return true
}

export function openPickup(bakery: DriverBakery) {
  const card = pickupCard(bakery)
  if (!card) return false
  if (card.dataset.stopId) rememberScreen(screenDay, card.dataset.stopId)
  revealStop(card)
  return true
}

function openFirstCustomer() {
  const cards = document.querySelectorAll("details[data-stop]")
  for (const card of cards) {
    if (!(card instanceof HTMLDetailsElement)) continue
    if (card.dataset.pickup) continue
    if (stopCardDone(card)) continue
    revealStop(card)
    return
  }
}

function stopGoodsCollected(
  stopId: string,
  bakeries: DriverBakery[],
  itemKeys: string[],
  isPacked: (stopId: string, bakery: DriverBakery) => boolean,
  isTaken: (stopId: string, itemKey: string) => boolean,
) {
  return stopReadyForGo(
    bakeries,
    bakeries.filter((bakery) => isPacked(stopId, bakery)),
    itemKeys,
    itemKeys.filter((key) => isTaken(stopId, key)),
  )
}

function roadOpen(pending: Pending, packed: Packed | null, photos: Set<DriverBakery>) {
  return BAKERIES.every((bakery) => {
    const list = pending[bakery]
    if (list.length === 0) return true
    return list.every((id) => (packed?.[id] ?? []).includes(bakery)) && photos.has(bakery)
  })
}

function nextOpenLeg(stops: readonly LegStop[], bakery: DriverBakery) {
  const open = stops.map((stop) => ({ ...stop, done: stop.done || stopDelivered(stop.id) }))
  return nextLeg(open, bakery)
}

function stopCardDone(card: HTMLDetailsElement) {
  return (
    card.dataset.localDelivered === "true" ||
    card.classList.contains("stop-done") ||
    card.classList.contains("opacity-60")
  )
}

function stopDelivered(id: string) {
  const card = document.querySelector(`details[data-stop-id="${CSS.escape(id)}"]`)
  return card instanceof HTMLDetailsElement && stopCardDone(card)
}

function distanceMeters(fromLat: number, fromLng: number, toLat: number, toLng: number) {
  const earth = 6371000
  const lat = ((toLat - fromLat) * Math.PI) / 180
  const lng = ((toLng - fromLng) * Math.PI) / 180
  const from = (fromLat * Math.PI) / 180
  const to = (toLat * Math.PI) / 180
  const step =
    Math.sin(lat / 2) ** 2 + Math.cos(from) * Math.cos(to) * Math.sin(lng / 2) ** 2
  return 2 * earth * Math.asin(Math.min(1, Math.sqrt(step)))
}

export function CustomerStopActions({
  stopId,
  bakeries,
  itemKeys,
  destination,
  latitude,
  longitude,
  day,
  shopify,
  confirmLabel,
}: {
  stopId: string
  bakeries: DriverBakery[]
  itemKeys: string[]
  destination: string
  latitude: number | null
  longitude: number | null
  day: string
  shopify: boolean
  confirmLabel: string
}) {
  const collected = useContext(CollectedGoodsContext)
  const { t, locale } = useDriverPhrase()
  const [arrivalClock, setArrivalClock] = useState("")
  const here = collected?.here ?? null
  useEffect(() => {
    if (!here || latitude == null || longitude == null) {
      setArrivalClock("")
      return
    }
    let cancelled = false
    void osrmDrivingRoutes([
      [here.latitude, here.longitude],
      [latitude, longitude],
    ]).then((routes) => {
      if (cancelled) return
      const ranked = rankRoutesByDistance(routes)
      setArrivalClock(formatRouteArrival(ranked[0]?.seconds ?? 0, Date.now(), locale))
    })
    return () => {
      cancelled = true
    }
  }, [here, latitude, longitude, locale])
  const arrival = confirmArrivalLabel(arrivalClock, t("routeEta", { time: "{time}" }))
  if (!collected) return null
  const collectedDone = stopGoodsCollected(
    stopId,
    bakeries,
    itemKeys,
    collected.isPacked,
    collected.isTaken,
  )
  const photographed =
    bakeries.length > 0 && bakeries.every((bakery) => collected.isPhotographed(bakery))
  const driving = customerOnTheWay({ activeLeg: collected.legId === stopId })
  const meters = collected.metersTo(latitude, longitude)
  const distance = (
    <p data-stop-distance="" className="text-sm font-medium">
      {meters == null ? t("stopDistanceUnknown") : t("stopDistance", { meters: Math.round(meters) })}
    </p>
  )
  if (
    customerStopButton({
      driving,
      collected: collectedDone,
      photographed,
      meters,
      located: meters != null,
    }) === "collect"
  ) {
    if (bakeries.length === 0) {
      return (
        <div className="mt-3">
          {distance}
        </div>
      )
    }
    return (
      <div className="mt-3 flex flex-col gap-2">
        {distance}
        <CollectGoodsButton stopId={stopId} bakeries={bakeries} itemKeys={itemKeys} />
      </div>
    )
  }
  const arrived = confirmAllowed({ meters, radius: ARRIVED_METERS, located: meters != null })
  return (
    <div className="mt-3 flex flex-col gap-2">
      <ConfirmStopButton
        stopId={stopId}
        shopify={shopify}
        day={day}
        label={confirmLabel}
        arrived={arrived}
        meters={meters}
        arrival={arrival}
      />
    </div>
  )
}

export function openFollowingBakery(bakery: string) {
  const index = BAKERIES.indexOf(bakery as DriverBakery)
  if (index < 0) return
  for (const next of BAKERIES.slice(index + 1)) {
    const card = pickupCard(next)
    if (!card) continue
    card.open = true
    const summary = card.querySelector("summary")
    if (summary instanceof HTMLElement) summary.scrollIntoView({ block: "start" })
    return
  }
}

function pickupCard(bakery: DriverBakery) {
  const card = document.querySelector(`details[data-pickup="${CSS.escape(bakery)}"]`)
  return card instanceof HTMLDetailsElement ? card : null
}

function openNextCard(details: HTMLDetailsElement) {
  const next = details.closest("li")?.nextElementSibling?.querySelector("details")
  if (!(next instanceof HTMLDetailsElement)) return
  revealStop(next)
}

export function useCollectedOnRoad() {
  const collected = useContext(CollectedGoodsContext)
  if (!collected) return true
  return !collected.collecting
}

export function useDriverDelivering() {
  const collected = useContext(CollectedGoodsContext)
  return Boolean(collected?.delivering)
}

export function useBakeryPickupReady(bakery: DriverBakery) {
  const collected = useContext(CollectedGoodsContext)
  if (!collected) return { ready: true, left: 0 }
  return { ready: collected.ready(bakery), left: collected.left(bakery) }
}

export function useBakeryPhotographed() {
  const collected = useContext(CollectedGoodsContext)
  return collected?.onPhotographed ?? null
}

export function useOpenUnpackedStop(bakery: DriverBakery) {
  const collected = useContext(CollectedGoodsContext)
  return () => {
    if (!collected) return
    const id = collected.nextId(bakery)
    if (id) openStop(id)
  }
}

export function PackedLine({
  stopId,
  bakery,
  itemKey,
  className,
  product,
  children,
  ...props
}: ComponentProps<"li"> & {
  stopId: string
  bakery: DriverBakery | ""
  itemKey: string
  product?: { name: string; quantity: number; invoice?: boolean }
}) {
  const collected = useContext(CollectedGoodsContext)
  const { t } = useDriverPhrase()
  const [correcting, setCorrecting] = useState(false)
  const [offer, setOffer] = useState(false)
  const unlockTap = useRef(0)
  const dragged = useRef(false)
  const packing = collected?.packing ?? null
  const egg = product ? isEggName(product.name) : false
  const markable = bakery !== "" || egg
  function mark() {
    if (!collected || !markable) return
    if (bakery !== "" && collected.packing !== bakery) collected.begin(bakery)
    if (collected.isTaken(stopId, itemKey)) {
      const now = Date.now()
      if (now - unlockTap.current > 700) {
        unlockTap.current = now
        return
      }
      unlockTap.current = 0
    } else {
      unlockTap.current = 0
    }
    collected.toggleItem(stopId, itemKey)
  }
  const hold = useLineHold(product ? () => setOffer(true) : null, product && markable ? mark : null)
  const done =
    packing != null &&
    markable &&
    bakery !== "" &&
    bakery !== packing &&
    collected?.isPacked(stopId, bakery) === true
  const picked = markable && collected?.isTaken(stopId, itemKey) === true
  return (
    <li
      {...props}
      data-item-bakery={bakery || undefined}
      data-picked={picked ? "true" : undefined}
      aria-pressed={markable ? picked : undefined}
      className={cn(
        className,
        "flex-wrap",
        (markable || product) && "cursor-pointer select-none touch-pan-y rounded-md px-2 py-1 [-webkit-touch-callout:none]",
        done && "rounded-md opacity-40",
        picked &&
          "relative isolate after:pointer-events-none after:absolute after:inset-0 after:z-10 after:rounded-md after:bg-black/35",
      )}
      onPointerDown={
        collected && markable
          ? (event) => {
              if (event.pointerType === "mouse" && event.button !== 0) return
              const startX = event.clientX
              const startY = event.clientY
              dragged.current = false
              const move = (next: PointerEvent) => {
                if (Math.abs(next.clientX - startX) > 10 || Math.abs(next.clientY - startY) > 10) {
                  dragged.current = true
                }
              }
              const end = () => {
                window.removeEventListener("pointermove", move)
                window.removeEventListener("pointerup", end)
                window.removeEventListener("pointercancel", end)
              }
              window.addEventListener("pointermove", move)
              window.addEventListener("pointerup", end)
              window.addEventListener("pointercancel", end)
            }
          : undefined
      }
      onClick={
        collected && markable
          ? (event) => {
              if (dragged.current) return
              const target = event.target
              if (target instanceof Element && target.closest("button, [role=dialog]")) return
              mark()
            }
          : undefined
      }
    >
      {children}
      {product ? (
        <LineCorrectText
          stopId={stopId}
          itemKey={itemKey}
          name={product.name}
          quantity={product.quantity}
          invoice={product.invoice}
          hold={hold}
        />
      ) : null}
      {product && offer ? (
        <button
          type="button"
          className="basis-full rounded-md bg-white px-2 py-2 text-left text-base font-semibold text-neutral-950"
          onClick={() => setCorrecting(true)}
        >
          {t("editProduct")}
        </button>
      ) : null}
      {product && correcting ? (
        <LineCorrectDialog
          stopId={stopId}
          itemKey={itemKey}
          name={product.name}
          quantity={product.quantity}
          bakery={bakery}
          onClose={() => setCorrecting(false)}
        />
      ) : null}
    </li>
  )
}

function storageKey(day: string) {
  return `collected-goods:${day}`
}

function isBakery(value: unknown): value is DriverBakery {
  return value === "Heidbüchel" || value === "Moss" || value === "Kockartz"
}

function readPacked(day: string): Packed {
  try {
    const raw = localStorage.getItem(storageKey(day))
    const parsed = raw ? JSON.parse(raw) : {}
    if (Array.isArray(parsed)) {
      return Object.fromEntries(
        parsed.filter((id) => typeof id === "string").map((id) => [id, [...BAKERIES]]),
      )
    }
    if (!parsed || typeof parsed !== "object") return {}
    const packed: Packed = {}
    for (const [id, bakeries] of Object.entries(parsed)) {
      if (!Array.isArray(bakeries)) continue
      const kept = bakeries.filter(isBakery)
      if (kept.length > 0) packed[id] = kept
    }
    return packed
  } catch {
    return {}
  }
}

function writePacked(day: string, packed: Packed) {
  localStorage.setItem(storageKey(day), JSON.stringify(packed))
}
