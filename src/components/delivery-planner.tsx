"use client"

import dynamic from "next/dynamic"
import { useRouter } from "next/navigation"
import { useEffect, useMemo, useRef, useState, useTransition, type DragEvent } from "react"
import { ChevronDown, Loader2 } from "lucide-react"

import {
  planDeliveries,
  remeasureDeliveries,
  removeWebsiteOrderFromTour,
  rescheduleTourStop,
  routeCardContents,
  saveDeliveryRoute,
  type DeliveryPlanResult,
  type DeliveryStop,
  type RouteCardLine,
} from "@/app/(dashboard)/routes/actions"
import type { RouteMapPoint } from "@/components/route-map"
import { depot, measureOrderedRoute } from "@/lib/route-straight"
import { DayBakeryGoodsButton } from "@/components/day-bakery-goods"
import { RouteStopEditor } from "@/components/route-stop-editor"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import { formatDeliveryDay, formatDriverClock, todayInBerlin } from "@/lib/delivery-date"
import { BAKERY_FILL, closedBakeryCardFill, routeCardLateFill } from "@/lib/bakery-card-fill"
import { BAKERY_COLOR, bakeryFromName, type DriverBakery } from "@/lib/product-photos"
import type { PlannableOrder } from "@/lib/orders"
import { insertAfterNearest, routeNeedsRoadMeasure, type SavedRoute } from "@/lib/route-plan"
import { groupDragIds, moveGroup } from "@/lib/route-group"
import { pinnedAfterDrop, pinnedAfterSave } from "@/lib/route-moved"

const RouteMap = dynamic(
  () => import("@/components/route-map").then((mod) => mod.RouteMap),
  {
    ssr: false,
    loading: () => (
      <div className="h-[32rem] animate-pulse rounded-lg bg-muted" />
    ),
  },
)

const MapboxRouteMap = dynamic(
  () =>
    import("@/components/mapbox-route-map").then((mod) => mod.MapboxRouteMap),
  {
    ssr: false,
    loading: () => (
      <div className="h-[32rem] animate-pulse rounded-lg bg-muted" />
    ),
  },
)

type ReadyPlan = Extract<DeliveryPlanResult, { ok: true }>

function deliveryKey(order: PlannableOrder) {
  return order.deliveryDate ?? ""
}

function defaultDeliveryDay(orders: PlannableOrder[]) {
  const today = todayInBerlin()
  const dates = [...new Set(orders.map(deliveryKey).filter(Boolean))].sort()
  return dates.find((date) => date >= today) ?? dates[0] ?? ""
}

function requestedDeliveryDay(
  orders: PlannableOrder[],
  savedPlans: Record<string, SavedRoute>,
  requested: string,
) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(requested)) {
    const known = orders.some((order) => deliveryKey(order) === requested) || savedPlans[requested]
    if (known) return requested
  }
  return defaultDeliveryDay(orders)
}

const PLANNER_MEMORY = "delivery-planner-day"

type DayMemory = {
  plan: ReadyPlan | null
  draftStops: DeliveryStop[] | null
  selected: string[]
  moved: string[]
}

function readDayMemory(day: string): DayMemory | null {
  if (typeof window === "undefined" || !day) return null
  try {
    const parsed = JSON.parse(sessionStorage.getItem(PLANNER_MEMORY) || "") as Record<string, DayMemory>
    const row = parsed?.[day]
    if (!row?.plan || row.plan.deliveryDate !== day) return null
    if (!Array.isArray(row.plan.stops) || !Array.isArray(row.plan.geometry)) return null
    return {
      plan: row.plan,
      draftStops: Array.isArray(row.draftStops) ? row.draftStops : null,
      selected: Array.isArray(row.selected) ? row.selected : [],
      moved: Array.isArray(row.moved) ? row.moved.filter((id) => typeof id === "string") : [],
    }
  } catch {
    return null
  }
}

function writeDayMemory(day: string, memory: DayMemory) {
  if (typeof window === "undefined" || !day) return
  try {
    const parsed = JSON.parse(sessionStorage.getItem(PLANNER_MEMORY) || "{}") as Record<string, DayMemory>
    const store = parsed && typeof parsed === "object" ? parsed : {}
    store[day] = memory
    sessionStorage.setItem(PLANNER_MEMORY, JSON.stringify(store))
  } catch {
    // The browser kept the day in the address. The route copy did not fit.
  }
}

function rememberDayInAddress(day: string) {
  if (typeof window === "undefined" || !day) return
  const url = new URL(window.location.href)
  if (url.searchParams.get("day") === day) return
  url.searchParams.set("day", day)
  window.history.replaceState(null, "", `${url.pathname}${url.search}`)
}

function ordersOnDay(orders: PlannableOrder[], day: string) {
  return orders
    .filter((order) => deliveryKey(order) === day)
    .sort((left, right) => {
      const rank = daySourceRank(left.source) - daySourceRank(right.source)
      if (rank !== 0) return rank
      if (left.source === "pickup" && right.source === "pickup") {
        return left.sequence - right.sequence
      }
      return 0
    })
}

function daySourceRank(source: PlannableOrder["source"]) {
  if (source === "pickup") return 0
  if (source === "subscription") return 1
  return 2
}

function deliveryCount(stops: DeliveryStop[]) {
  const count = stops.filter((stop) => !stop.id.startsWith("pick:")).length
  const mod10 = count % 10
  const mod100 = count % 100
  const word =
    mod10 === 1 && mod100 !== 11
      ? "доставка"
      : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)
        ? "доставки"
        : "доставок"
  return `${count} ${word}`
}

function formatDistance(meters: number) {
  return `${(meters / 1000).toFixed(1)} км`
}

function formatDuration(seconds: number) {
  const minutes = Math.max(1, Math.round(seconds / 60))
  if (minutes < 60) return `${minutes} мин`
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return rest === 0 ? `${hours} ч` : `${hours} ч ${rest} мин`
}

function stopNumbers(stops: Array<{ id: string }>, mailed: Set<string>) {
  const numbers: Record<string, number> = {}
  let index = 0
  for (const stop of stops) {
    if (mailed.has(stop.id)) continue
    index += 1
    numbers[stop.id] = index
  }
  return numbers
}

function locatedSelection(orders: PlannableOrder[], day: string) {
  return ordersOnDay(orders, day)
    .filter((order) => order.latitude !== null && order.longitude !== null)
    .map((order) => order.id)
}

function planFromSaved(
  orders: PlannableOrder[],
  day: string,
  saved: SavedRoute | undefined,
  mailed: Set<string>,
  refunded: Set<string> = new Set(),
): ReadyPlan | null {
  if (!day || !saved) return null
  const byId = new Map(orders.map((order) => [order.id, order]))
  const stops: DeliveryStop[] = []
  let droppedMail = false
  for (const id of saved.stopIds) {
    if (mailed.has(id) || refunded.has(id)) {
      droppedMail = true
      continue
    }
    const order = byId.get(id)
    if (!order || order.latitude === null || order.longitude === null) continue
    stops.push({
      id: order.id,
      number: order.number,
      customer: order.customer,
      phone: order.phone,
      address: order.address,
      latitude: order.latitude,
      longitude: order.longitude,
    })
  }
  if (stops.length === 0 || stops.every((stop) => stop.id.startsWith("pick:"))) return null
  return {
    ok: true,
    depotName: depot.name,
    depotAddress: depot.address,
    deliveryDate: day,
    stops,
    skippedWithoutCoordinates: 0,
    distanceMeters: droppedMail ? 0 : saved.distanceMeters,
    durationSeconds: droppedMail ? 0 : saved.durationSeconds,
    geometry: droppedMail ? [] : saved.geometry,
    roadRoute: droppedMail ? false : saved.roadRoute,
  }
}

function savedSelection(
  orders: PlannableOrder[],
  day: string,
  saved: SavedRoute | undefined,
  mailed: Set<string>,
) {
  const available = locatedSelection(orders, day).filter((id) => !mailed.has(id))
  const known = new Set(available)
  const ids = saved?.stopIds.filter((id) => known.has(id) && !id.startsWith("pick:")) ?? []
  return ids.length > 0 ? ids : available
}

function rememberRoute(plan: ReadyPlan): SavedRoute | null {
  if (!plan.deliveryDate) return null
  return {
    stopIds: plan.stops.map((stop) => stop.id),
    distanceMeters: plan.distanceMeters,
    durationSeconds: plan.durationSeconds,
    geometry: plan.geometry,
    roadRoute: plan.roadRoute,
  }
}

function withMeasuredOrder(plan: ReadyPlan, stops: DeliveryStop[]): ReadyPlan {
  const measured = measureOrderedRoute(
    stops.map((stop) => ({
      id: stop.id,
      address: stop.address,
      latitude: stop.latitude,
      longitude: stop.longitude,
    })),
  )

  return {
    ...plan,
    stops,
    distanceMeters: measured.distanceMeters,
    durationSeconds: measured.durationSeconds,
    geometry: measured.geometry?.coordinates ?? [],
  }
}

export function DeliveryPlanner({
  orders,
  days: listedDays,
  mapboxToken,
  savedPlans,
  postalIds,
  refundedIds = [],
  initialDay = "",
}: {
  orders: PlannableOrder[]
  days?: Array<[string, number]>
  mapboxToken: string
  savedPlans: Record<string, SavedRoute>
  postalIds: string[]
  refundedIds?: string[]
  initialDay?: string
}) {
  const router = useRouter()
  const openingDay = requestedDeliveryDay(orders, savedPlans, initialDay)
  const openingPostal = new Set(postalIds)
  const refunded = new Set(refundedIds)
  const openingPlan = planFromSaved(orders, openingDay, savedPlans[openingDay], openingPostal, refunded)
  const [day, setDay] = useState(openingDay)
  useEffect(() => {
    if (initialDay) setDay(initialDay)
  }, [initialDay])
  const [storedPlans, setStoredPlans] = useState(savedPlans)
  const [postal, setPostal] = useState(openingPostal)
  const [selected, setSelected] = useState(() =>
    savedSelection(orders, openingDay, savedPlans[openingDay], openingPostal),
  )
  const [pending, startTransition] = useTransition()
  const [plan, setPlan] = useState<ReadyPlan | null>(openingPlan)
  const [numbers, setNumbers] = useState<Record<string, number>>(() =>
    stopNumbers(openingPlan?.stops ?? [], openingPostal),
  )
  const [draftStops, setDraftStops] = useState<DeliveryStop[] | null>(null)
  const [pinned, setPinned] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [overId, setOverId] = useState<string | null>(null)
  const [cardLines, setCardLines] = useState<Record<string, RouteCardLine[]> | null>(null)
  const [cardTimes, setCardTimes] = useState<Record<string, string>>({})
  const [cardDay, setCardDay] = useState("")
  const [cardFailed, setCardFailed] = useState(false)
  const selectedSet = useMemo(() => new Set(selected), [selected])
  const postalKey = [...postalIds].sort().join("|")
  const appliedPostal = useRef(postalKey)
  useEffect(() => {
    if (appliedPostal.current === postalKey) return
    const previous = new Set(appliedPostal.current.split("|").filter(Boolean))
    appliedPostal.current = postalKey
    const next = new Set(postalIds)
    const returned = [...previous].filter((id) => !next.has(id))
    setPostal(next)
    setSelected((current) => {
      const kept = current.filter((id) => !next.has(id))
      for (const id of returned) {
        if (!kept.includes(id)) kept.push(id)
      }
      return kept
    })
    setPlan((current) => {
      if (!current) return current
      const byId = new Map(
        ordersOnDay(orders, current.deliveryDate ?? "").map((order) => [order.id, order]),
      )
      const stops = current.stops.filter((stop) => !next.has(stop.id))
      for (const id of returned) {
        const order = byId.get(id)
        if (!order || order.latitude === null || order.longitude === null) continue
        if (stops.some((stop) => stop.id === order.id)) continue
        stops.push({
          id: order.id,
          number: order.number,
          customer: order.customer,
          phone: order.phone,
          address: order.address,
          latitude: order.latitude,
          longitude: order.longitude,
        })
      }
      const same =
        stops.length === current.stops.length &&
        stops.every((stop, index) => stop.id === current.stops[index]?.id)
      if (same) return current
      return {
        ...current,
        stops,
        geometry: [],
        roadRoute: false,
        distanceMeters: 0,
        durationSeconds: 0,
      }
    })
  }, [postalKey, postalIds, orders])

  function reloadCards() {
    if (!day) return
    routeCardContents(day)
      .then((next) => {
        setCardLines(next.lines)
        setCardTimes(next.deliveredAt)
        setCardDay(day)
        setCardFailed(false)
      })
      .catch(() => setCardFailed(true))
  }

  function dropMovedStop(stopId: string) {
    setPlan((current) => (current ? { ...current, stops: current.stops.filter((stop) => stop.id !== stopId) } : current))
    setDraftStops((current) => current?.filter((stop) => stop.id !== stopId) ?? null)
    setPinned((current) => pinnedAfterDrop(current, stopId))
    reloadCards()
  }

  useEffect(() => {
    if (!day) return
    let cancel = false
    setCardFailed(false)
    async function load() {
      try {
        const next = await routeCardContents(day)
        if (cancel) return
        setCardLines(next.lines)
        setCardTimes(next.deliveredAt)
        setCardDay(day)
        setCardFailed(false)
      } catch {
        if (cancel) return
        setCardDay(day)
        setCardFailed(true)
      }
    }
    void load()
    const timer = window.setInterval(() => void load(), 15_000)
    const onFocus = () => void load()
    window.addEventListener("focus", onFocus)
    return () => {
      cancel = true
      window.clearInterval(timer)
      window.removeEventListener("focus", onFocus)
    }
  }, [day])
  useEffect(() => {
    rememberDayInAddress(day)
    const kept = readDayMemory(day)
    if (!kept?.plan) return
    setPlan(kept.plan)
    setDraftStops(kept.draftStops)
    setNumbers(stopNumbers(kept.plan.stops, postal))
    setSelected(kept.selected)
    setPinned(kept.moved)
    // The address and the saved copy are read once, when this screen opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const skipMemoryWrite = useRef(true)
  useEffect(() => {
    if (skipMemoryWrite.current) {
      skipMemoryWrite.current = false
      return
    }
    writeDayMemory(day, { plan, draftStops, selected, moved: pinned })
  }, [day, plan, draftStops, selected, pinned])
  const dayOrders = useMemo(() => ordersOnDay(orders, day), [orders, day])
  const visibleOrders = useMemo(
    () =>
      dayOrders.filter(
        (order) => order.source !== "pickup" && !postal.has(order.id),
      ),
    [dayOrders, postal],
  )
  const missingOrders = useMemo(() => {
    if (!plan) return []
    const placed = new Set(plan.stops.map((stop) => stop.id))
    return visibleOrders.filter(
      (order) =>
        order.latitude !== null &&
        order.longitude !== null &&
        !placed.has(order.id),
    )
  }, [plan, visibleOrders])
  const postalOrders = useMemo(
    () =>
      dayOrders.filter(
        (order) => order.source !== "pickup" && postal.has(order.id),
      ),
    [dayOrders, postal],
  )
  const selectable = visibleOrders.filter(
    (order) => order.latitude !== null && order.longitude !== null,
  )
  const days = useMemo(() => {
    if (listedDays) return listedDays
    const counts = new Map<string, number>()
    for (const order of orders) {
      if (order.source === "pickup" || postal.has(order.id)) continue
      const key = deliveryKey(order)
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }

    return [...counts.entries()].sort(([left], [right]) => {
      if (!left) return 1
      if (!right) return -1
      return left.localeCompare(right)
    })
  }, [listedDays, orders, postal])

  function chooseDay(nextDay: string) {
    writeDayMemory(day, { plan, draftStops, selected, moved: pinned })
    setDay(nextDay)
    if (listedDays) {
      router.push(`/routes?day=${encodeURIComponent(nextDay)}`)
      return
    }
    setError(null)
    const kept = readDayMemory(nextDay)
    const nextPlan =
      kept?.plan?.deliveryDate === nextDay ? kept.plan : planFromSaved(orders, nextDay, storedPlans[nextDay], postal, refunded)
    setPlan(nextPlan)
    setDraftStops(kept?.plan?.deliveryDate === nextDay ? kept.draftStops : null)
    setNumbers(stopNumbers(nextPlan?.stops ?? [], postal))
    setSelected(
      kept?.plan?.deliveryDate === nextDay && kept.selected
        ? kept.selected
        : savedSelection(orders, nextDay, storedPlans[nextDay], postal),
    )
    setPinned(kept?.plan?.deliveryDate === nextDay ? kept.moved : [])
    rememberDayInAddress(nextDay)
  }

  function toggle(id: string, checked: boolean) {
    setSelected((current) => {
      if (checked) return current.includes(id) ? current : [...current, id]
      return current.filter((item) => item !== id)
    })
  }

  const mapPoints = useMemo(() => {
    const depotPoint: RouteMapPoint = {
      id: depot.id,
      latitude: depot.latitude,
      longitude: depot.longitude,
      kind: "home",
      label: "Д",
      title: depot.name,
      detail: depot.address,
    }
    const times = cardDay === day ? cardTimes : {}
    const stops: RouteMapPoint[] = plan
      ? plan.stops.filter((stop) => !postal.has(stop.id)).map((stop) => {
          const marked = times[stop.id]
          const stamp = marked
            ? `${stop.id.startsWith("pick:") ? "Забрано" : "Доставлено"} в ${formatDriverClock(marked, "ru-RU")}`
            : ""
          return {
            id: stop.id,
            latitude: stop.latitude,
            longitude: stop.longitude,
            kind: stop.id.startsWith("pick:") ? "pickup" as const : "stop" as const,
            done: Boolean(marked),
            moved: pinned.includes(stop.id) && !stop.id.startsWith("pick:"),
            label: numbers[stop.id] == null ? "" : String(numbers[stop.id]),
            title: `${numbers[stop.id] ?? ""}. ${stop.number} · ${stop.customer}`,
            detail: stamp ? `${stop.address} · ${stamp}` : stop.address,
          }
        })
      : visibleOrders.flatMap((order) => {
          if (!selectedSet.has(order.id)) return []
          if (order.latitude === null || order.longitude === null) return []

          return [
            {
              id: order.id,
              latitude: order.latitude,
              longitude: order.longitude,
              kind: "stop" as const,
              label: "•",
              title: `${order.number} · ${order.customer}`,
              detail: order.address,
            },
          ]
        })

    const leftOut: RouteMapPoint[] = missingOrders.flatMap((order) => {
      if (order.latitude === null || order.longitude === null) return []
      return [
        {
          id: order.id,
          latitude: order.latitude,
          longitude: order.longitude,
          kind: "stop" as const,
          label: "+",
          title: `Не в маршруте · ${order.number} · ${order.customer}`,
          detail: order.address,
        },
      ]
    })
    const mailed: RouteMapPoint[] = postalOrders.flatMap((order) => {
      if (order.latitude === null || order.longitude === null) return []
      return [
        {
          id: order.id,
          latitude: order.latitude,
          longitude: order.longitude,
          kind: "postal" as const,
          label: "П",
          title: `Почтой · ${order.number} · ${order.customer}`,
          detail: order.address,
        },
      ]
    })

    return [depotPoint, ...stops, ...leftOut, ...mailed]
  }, [plan, postal, visibleOrders, selectedSet, postalOrders, missingOrders, numbers, cardDay, cardTimes, day, pinned])
  useEffect(() => {
    if (!plan || plan.deliveryDate !== day || draftStops) return
    const placed = new Set(plan.stops.map((stop) => stop.id))
    const missing = visibleOrders.filter(
      (order) =>
        order.latitude !== null &&
        order.longitude !== null &&
        !placed.has(order.id),
    )
    if (missing.length === 0) return
    let stops = plan.stops.filter((stop) => !postal.has(stop.id))
    for (const order of missing) {
      if (order.latitude === null || order.longitude === null || stops.length >= 100) continue
      stops = insertAfterNearest(stops, {
        id: order.id,
        number: order.number,
        customer: order.customer,
        phone: order.phone,
        address: order.address,
        latitude: order.latitude,
        longitude: order.longitude,
      })
    }
    if (stops.length === plan.stops.length) return
    setNumbers(stopNumbers(stops, postal))
    setPlan({
      ...plan,
      stops,
      geometry: [],
      roadRoute: false,
      distanceMeters: 0,
      durationSeconds: 0,
    })
  }, [plan, day, draftStops, visibleOrders, postal])
  const measuredWithoutMail = useRef("")
  useEffect(() => {
    if (!plan || !routeNeedsRoadMeasure(plan.geometry.length, plan.roadRoute) || !mapboxToken) return
    const stops = plan.stops.filter((stop) => !postal.has(stop.id))
    if (stops.length === 0 || stops.every((stop) => stop.id.startsWith("pick:"))) return
    const orderKey = stops.map((stop) => stop.id).join("|")
    if (measuredWithoutMail.current === orderKey) return
    measuredWithoutMail.current = orderKey
    startTransition(async () => {
      const result = await remeasureDeliveries(stops)
      if (!result.ok) return
      setPlan((current) => {
        if (!current) return current
        if (current.stops.map((stop) => stop.id).join("|") !== orderKey) return current
        return {
          ...current,
          stops,
          distanceMeters: result.distanceMeters,
          durationSeconds: result.durationSeconds,
          geometry: result.geometry,
          roadRoute: result.roadRoute,
        }
      })
      const dayKey = plan.deliveryDate ?? ""
      const saved = storedPlans[dayKey]
      if (result.roadRoute && storedPlans[plan.deliveryDate ?? ""] && saved?.stopIds.join("|") === orderKey) {
        const stored = await saveDeliveryRoute({
          deliveryDate: plan.deliveryDate,
          stops,
          distanceMeters: result.distanceMeters,
          durationSeconds: result.durationSeconds,
          geometry: result.geometry,
          roadRoute: true,
        })
        if (!stored.ok) return
        setStoredPlans((current) => ({
          ...current,
          [dayKey]: {
            stopIds: stops.map((stop) => stop.id),
            distanceMeters: result.distanceMeters,
            durationSeconds: result.durationSeconds,
            geometry: result.geometry,
            roadRoute: true,
          },
        }))
      }
    })
  }, [plan, postal, mapboxToken, storedPlans])

  const mapPath = useMemo(
    () =>
      plan?.geometry.map(
        ([longitude, latitude]) => [latitude, longitude] as [number, number],
      ) ?? [],
    [plan],
  )
  const numbersMoved = Boolean(
    plan &&
      (draftStops ?? plan.stops)
        .filter((stop) => !postal.has(stop.id))
        .some((stop, index) => numbers[stop.id] !== index + 1),
  )

  function arrangedStops() {
    return draftStops ?? plan?.stops ?? []
  }

  function stageStops(stops: DeliveryStop[]) {
    setDraftStops(stops)
  }

  function placeStops(fromIds: string[], toId: string | null) {
    if (!plan || fromIds.length === 0) return
    const stops = arrangedStops()
    const nextIds = moveGroup(stops.map((stop) => stop.id), fromIds, toId)
    if (nextIds.join("|") === stops.map((stop) => stop.id).join("|")) return
    const byId = new Map(stops.map((stop) => [stop.id, stop]))
    stageStops(nextIds.flatMap((id) => {
      const stop = byId.get(id)
      return stop ? [stop] : []
    }))
    setPinned((current) => [...new Set([...current, ...fromIds])])
  }

  function moveStop(fromId: string, toId: string) {
    placeStops([fromId], toId)
  }

  function buildPlan() {
    setError(null)
    setPinned([])
    const pickupIds = ordersOnDay(orders, day)
      .filter((order) => order.source === "pickup" && order.latitude !== null && order.longitude !== null)
      .map((order) => order.id)
    const chosen = visibleOrders.flatMap((order) =>
      order.latitude === null || order.longitude === null ? [] : [order.id],
    )
    setSelected(chosen)
    const ids = [...chosen, ...pickupIds]
    startTransition(async () => {
      const result = await planDeliveries(ids)

      if (!result.ok) {
        setPlan(null)
        setDraftStops(null)
        setNumbers({})
        setError(result.error)
        return
      }

      setPlan(result)
      setDraftStops(null)
      setNumbers(stopNumbers(result.stops, postal))
    })
  }

  function savePlan() {
    if (!plan) return
    const placed = new Set((draftStops ?? plan.stops).map((stop) => stop.id))
    let stops = (draftStops ?? plan.stops).filter((stop) => !postal.has(stop.id))
    for (const order of visibleOrders) {
      if (order.latitude === null || order.longitude === null) continue
      if (placed.has(order.id) || stops.length >= 100) continue
      stops = insertAfterNearest(stops, {
        id: order.id,
        number: order.number,
        customer: order.customer,
        phone: order.phone,
        address: order.address,
        latitude: order.latitude,
        longitude: order.longitude,
      })
      placed.add(order.id)
    }
    const next = withMeasuredOrder(plan, stops)
    setError(null)
    startTransition(async () => {
      const measured = await remeasureDeliveries(stops)
      const ready = measured.ok
        ? {
            ...next,
            distanceMeters: measured.distanceMeters,
            durationSeconds: measured.durationSeconds,
            geometry: measured.geometry,
            roadRoute: measured.roadRoute,
          }
        : next
      const stored = await saveDeliveryRoute(ready)
      if (!stored.ok) {
        setError(stored.error)
        return
      }
      setPlan(ready)
      setDraftStops(null)
      setNumbers(stopNumbers(ready.stops, postal))
      setPinned(pinnedAfterSave())
      const route = rememberRoute(ready)
      if (!route || !ready.deliveryDate) return
      setStoredPlans((current) => ({ ...current, [ready.deliveryDate!]: route }))
    })
  }

  function finishPlan() {
    if (!plan) return
    const stops = (draftStops ?? plan.stops).filter((stop) => !postal.has(stop.id))
    const pinnedSet = new Set(pinned)
    let last = -1
    stops.forEach((stop, index) => {
      if (pinnedSet.has(stop.id)) last = index
    })
    const prefix = (last >= 0 ? stops.slice(0, last + 1) : stops).map((stop) => stop.id)
    const pickupIds = ordersOnDay(orders, day)
      .filter((order) => order.source === "pickup" && order.latitude !== null && order.longitude !== null)
      .map((order) => order.id)
    const chosen = visibleOrders.flatMap((order) =>
      order.latitude === null || order.longitude === null ? [] : [order.id],
    )
    const ids = [...new Set([...prefix, ...chosen, ...pickupIds])]
    setError(null)
    startTransition(async () => {
      const result = await planDeliveries(ids, prefix)
      if (!result.ok) {
        setError(result.error)
        return
      }
      const stored = await saveDeliveryRoute(result)
      if (!stored.ok) {
        setError(stored.error)
        return
      }
      setPlan(result)
      setDraftStops(null)
      setNumbers(stopNumbers(result.stops, postal))
      setPinned(pinnedAfterSave())
      setSelected(chosen)
      const route = rememberRoute(result)
      if (!route || !result.deliveryDate) return
      setStoredPlans((current) => ({ ...current, [result.deliveryDate!]: route }))
    })
  }

  const planKey = plan ? plan.stops.map((stop) => stop.id).join("|") : ""
  const storedKey = plan?.deliveryDate
    ? (storedPlans[plan.deliveryDate]?.stopIds.join("|") ?? "")
    : ""
  const routeSaved = planKey !== "" && planKey === storedKey

  if (orders.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Нет заказов для доставки</CardTitle>
          <CardDescription>
            Сначала синхронизируйте заказы на панели управления.
          </CardDescription>
        </CardHeader>
      </Card>
    )
  }

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,36rem)_minmax(0,1fr)]">
      <Card>
        <CardHeader>
          <CardTitle>Доставки</CardTitle>
          <CardDescription>
            {day ? formatDeliveryDay(day) : "Без даты доставки"}. Выбрано{" "}
            {selected.filter((id) => selectable.some((order) => order.id === id)).length} из{" "}
            {selectable.length}.
            {postalOrders.length > 0
              ? ` Почтой ${postalOrders.length}: на карте жёлтым, в маршрут не входят.`
              : " У клиента можно убрать этот день или перенести его. Заказ с сайта можно убрать из тура: в списке заказов он останется."}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-muted-foreground">День доставки</span>
            <select
              value={day}
              onChange={(event) => chooseDay(event.target.value)}
              className="h-8 rounded-lg border border-input bg-background px-2"
            >
              {days.map(([date, count]) => (
                <option key={date || "none"} value={date}>
                  {date ? formatDeliveryDay(date) : "Без даты"} · {count}
                </option>
              ))}
            </select>
          </label>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                setSelected(
                  selectable.filter((order) => !postal.has(order.id)).map((order) => order.id),
                )
              }
            >
              Выбрать все
            </Button>
            <Button
              type="button"
              variant="ghost"
                onClick={() => {
                setSelected([])
                setPlan(null)
                setDraftStops(null)
                setNumbers({})
                setPinned([])
                setError(null)
              }}
            >
              Сбросить
            </Button>
            <Button type="button" disabled={pending} onClick={buildPlan}>
              {pending ? <Loader2 className="animate-spin" /> : null}
              Построить маршрут
            </Button>
            {plan ? (
              <Button
                type="button"
                variant={routeSaved && missingOrders.length === 0 ? "outline" : "default"}
                disabled={pending}
                onClick={savePlan}
              >
                Сохранить порядок
              </Button>
            ) : null}
            {plan ? (
              <Button type="button" variant="outline" disabled={pending} onClick={finishPlan}>
                {pending ? <Loader2 className="animate-spin" /> : null}
                Сохранить и достроить
              </Button>
            ) : null}
          </div>
          <DayBakeryGoodsButton key={day} day={day} />
          <p className="text-sm text-muted-foreground">
            {missingOrders.length > 0
              ? "«Сохранить порядок» добавит заказ, которого ещё нет в маршруте, рядом с ближайшей остановкой. Остальной порядок останется."
              : routeSaved
                ? "Порядок сохранён. Смена дня его не меняет, и сам он больше не перестраивается."
                : "«Построить маршрут» собирает все доставки этого дня в один путь и ничего не записывает. Поставьте нужных клиентов в начало и нажмите «Сохранить и достроить»: они останутся первыми, остальные встанут следом по дороге."}
          </p>
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          {plan ? <RouteOrder key={`route-${day}`} plan={{ ...plan, stops: (draftStops ?? plan.stops).filter((stop) => !postal.has(stop.id)) }} numbers={numbers} pending={pending} onSave={savePlan} draggingId={draggingId} overId={overId} setDraggingId={setDraggingId} setOverId={setOverId} moveGroupStops={placeStops} contents={cardDay === day ? cardLines : null} contentsFailed={cardDay === day && cardFailed} deliveredAt={cardDay === day ? cardTimes : {}} movedIds={pinned} onCardsReload={reloadCards} onStopMoved={dropMovedStop} /> : (
          <div className="flex flex-col gap-4">
            {[
              { title: "Абонементы", orders: visibleOrders.filter((order) => order.source === "subscription") },
              { title: "Заказы с сайта", orders: visibleOrders.filter((order) => order.source !== "subscription") },
            ].map((group) =>
              group.orders.length === 0 ? null : (
                <div key={group.title} className="flex flex-col gap-2">
                  <h3 className="text-sm font-medium">{group.title}</h3>
            {group.orders.map((order) => {
              const hasCoordinates =
                order.latitude !== null && order.longitude !== null

              return (
                <div key={order.id} className="rounded-lg border px-3 py-3">
                  <Label className="items-start gap-3 font-normal">
                    <Checkbox
                      checked={selectedSet.has(order.id)}
                      disabled={!hasCoordinates}
                      onCheckedChange={(checked) => toggle(order.id, checked)}
                    />
                    <span className="grid min-w-0 gap-0.5">
                      <span className="font-medium">
                        {order.number} · {order.customer}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {order.address}
                      </span>
                      {order.summary ? (
                        <span className="text-xs text-muted-foreground">{order.summary}</span>
                      ) : null}
                      {!hasCoordinates ? (
                        <span className="text-xs text-destructive">
                          Нет координат
                        </span>
                      ) : null}
                    </span>
                  </Label>
                  {order.source === "subscription" ? (
                    <TourDayActions
                      stopId={order.id}
                      day={day}
                      customer={order.customer}
                      onDone={() => {
                        setPlan(null)
                        setDraftStops(null)
                        setNumbers({})
                        setSelected((current) => current.filter((id) => id !== order.id))
                      }}
                    />
                  ) : order.source === "shopify" ? (
                    <WebsiteTourAction
                      orderId={order.id}
                      day={day}
                      customer={`${order.number} · ${order.customer}`}
                      onDone={() => {
                        setPlan(null)
                        setDraftStops(null)
                        setNumbers({})
                        setSelected((current) => current.filter((id) => id !== order.id))
                      }}
                    />
                  ) : null}
                </div>
              )
            })}
                </div>
              ),
            )}
          </div>
          )}
          <MissingDay orders={missingOrders} />
          <PostalNotes
            orders={postalOrders}
            contents={cardDay === day ? cardLines : null}
            contentsFailed={cardDay === day && cardFailed}
          />
        </CardContent>
      </Card>
      <div className="lg:sticky lg:top-4">
        <Card>
          <CardHeader>
            <CardTitle>Карта</CardTitle>
            <CardDescription>
              {plan
                ? `${plan.deliveryDate ? `${formatDeliveryDay(plan.deliveryDate)} · ` : ""}${deliveryCount(plan.stops.filter((stop) => !postal.has(stop.id)))} · ${formatDistance(plan.distanceMeters)} · ${formatDuration(plan.durationSeconds)}${plan.roadRoute ? " · по дорогам, с учётом односторонних" : ""}${postalOrders.length > 0 ? ` · почтой ${postalOrders.length}` : ""}`
                : "На карте пекарня и выбранные адреса этого дня. Жёлтые метки — почта, маршрут к ним не строится."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {mapboxToken ? (
              <MapboxRouteMap
                token={mapboxToken}
                points={mapPoints}
                path={plan?.geometry ?? []}
                onReorder={plan ? moveStop : undefined}
              />
            ) : (
              <RouteMap
                points={mapPoints}
                path={mapPath}
                onReorder={plan ? moveStop : undefined}
              />
            )}
            {numbersMoved ? (
              <Button type="button" className="mt-3" disabled={pending} onClick={savePlan}>
                {pending ? <Loader2 className="animate-spin" /> : null}
                Сохранить
              </Button>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

function MissingDay({ orders }: { orders: PlannableOrder[] }) {
  if (orders.length === 0) return null
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-muted-foreground">
        Этот заказ уже есть на выбранный день, но построенный маршрут его не содержит. «Сохранить порядок» добавит его рядом с ближайшей остановкой.
      </p>
      {orders.map((order) => (
        <div key={order.id} className="rounded-lg border px-3 py-2 text-sm">
          <span className="font-medium">
            {order.number} · {order.customer}
          </span>
          <span className="mt-0.5 block text-muted-foreground">{order.address}</span>
          {order.summary ? (
            <span className="mt-0.5 block text-xs text-muted-foreground">{order.summary}</span>
          ) : null}
        </div>
      ))}
    </div>
  )
}

function PostalNotes({
  orders,
  contents,
  contentsFailed,
}: {
  orders: PlannableOrder[]
  contents: Record<string, RouteCardLine[]> | null
  contentsFailed: boolean
}) {
  const [openId, setOpenId] = useState<string | null>(null)
  if (orders.length === 0) return null
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-muted-foreground">
        Почтой. На карте жёлтым, маршрут к ним не строится. Нажмите карточку, чтобы увидеть заказ.
      </p>
      {orders.map((order) => (
        <div
          key={order.id}
          className={`rounded-lg border border-yellow-400 bg-yellow-100 px-3 py-2 text-sm ${
            openId === order.id ? "ring-2 ring-foreground/30" : ""
          }`}
        >
          <div
            className="cursor-pointer"
            onClick={() => setOpenId((current) => (current === order.id ? null : order.id))}
          >
            <span className="font-medium">
              Почтой · {order.number} · {order.customer}
            </span>
            <span className="mt-0.5 block text-muted-foreground">{order.address}</span>
            {order.latitude === null || order.longitude === null ? (
              <span className="mt-0.5 block text-xs text-destructive">Нет координат</span>
            ) : null}
          </div>
          {openId === order.id ? (
            <StopContents
              lines={contents ? contents[order.id] ?? [] : null}
              failed={contentsFailed}
              stamp=""
              nextCustomer={false}
              onNext={() => {}}
            />
          ) : null}
        </div>
      ))}
    </div>
  )
}

function RouteOrder({
  plan,
  numbers,
  pending,
  onSave,
  draggingId,
  overId,
  setDraggingId,
  setOverId,
  moveGroupStops,
  contents,
  contentsFailed,
  deliveredAt,
  movedIds,
  onCardsReload,
  onStopMoved,
}: {
  plan: ReadyPlan
  numbers: Record<string, number>
  pending: boolean
  onSave: () => void
  draggingId: string | null
  overId: string | null
  setDraggingId: (id: string | null) => void
  setOverId: (id: string | null) => void
  moveGroupStops: (fromIds: string[], toId: string | null) => void
  contents: Record<string, RouteCardLine[]> | null
  contentsFailed: boolean
  deliveredAt: Record<string, string>
  movedIds: string[]
  onCardsReload: () => void
  onStopMoved: (stopId: string) => void
}) {
  const listRef = useRef<HTMLOListElement>(null)
  const [openId, setOpenId] = useState<string | null>(null)
  const [picked, setPicked] = useState<string[]>([])

  function droppedIds(event: DragEvent) {
    const fromTransfer = event.dataTransfer.getData("text/plain").split("\n").filter(Boolean)
    if (fromTransfer.length > 0) return fromTransfer
    return groupDragIds(picked, draggingId ?? "").filter(Boolean)
  }

  function togglePicked(id: string) {
    setPicked((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]))
  }

  function openRelative(step: 1 | -1) {
    const from = plan.stops.findIndex((stop) => stop.id === openId)
    const scan = step > 0 ? plan.stops.slice(from + 1) : plan.stops.slice(0, Math.max(from, 0)).reverse()
    const next = scan.find((stop) => !stop.id.startsWith("pick:"))
    if (!next) return
    setOpenId(next.id)
    listRef.current?.focus({ preventScroll: true })
    requestAnimationFrame(() => {
      document.getElementById(`route-stop-${next.id}`)?.scrollIntoView({ block: "nearest" })
    })
  }

  const numbersMoved = plan.stops.some((stop, index) => numbers[stop.id] !== index + 1)
  const customers = plan.stops.filter((stop) => !stop.id.startsWith("pick:"))
  const marked = customers.filter((stop) => deliveredAt[stop.id]).length

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground">
          Нажмите карточку, чтобы увидеть заказ. У абонемента здесь меняются число, дата и позиции. Стрелка вниз открывает следующего клиента. Потяните номер, чтобы поменять порядок. Несколько карточек: Command на Mac или Ctrl на Windows, затем потяните номер любой из них.
          {picked.length > 0 ? ` Выбрано: ${picked.length}.` : ""}
          {marked > 0 ? ` Зелёным — уже отмечено водителем: ${marked} из ${customers.length}.` : ""}
        </p>
        {numbersMoved ? (
          <Button type="button" disabled={pending} onClick={onSave}>
            {pending ? <Loader2 className="animate-spin" /> : null}
            Сохранить
          </Button>
        ) : null}
      </div>
      <ol
        ref={listRef}
        tabIndex={0}
        className="flex flex-col gap-2 outline-none focus-visible:ring-2 focus-visible:ring-foreground/20"
        onKeyDown={(event) => {
          const target = event.target
          if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return
          if (event.key === "Escape") {
            setPicked([])
            return
          }
          if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return
          event.preventDefault()
          openRelative(event.key === "ArrowDown" ? 1 : -1)
        }}
      >
        <li className="rounded-lg border border-blue-300 bg-blue-50 px-3 py-2 text-sm">
          <span className="font-medium">{plan.depotName}</span>
          <span className="mt-0.5 block text-muted-foreground">Старт · {plan.depotAddress}</span>
        </li>
        {plan.stops.map((stop, index) => {
          const pickup = stop.id.startsWith("pick:")
          const moved = movedIds.includes(stop.id) && !pickup
          const markedAt = deliveredAt[stop.id] ?? ""
          const cardBakeries = stopBakeries(contents?.[stop.id])
          const cardBakery = stopCardBakery(stop, cardBakeries)
          const lateFill = routeCardLateFill(
            contents?.[stop.id],
            openId !== stop.id && !markedAt && !moved,
            cardBakery ? BAKERY_FILL[cardBakery] : "var(--card)",
          )
          const cardFill = lateFill || markedAt || moved ? "" : closedBakeryCardFill(cardBakeries, openId !== stop.id)
          const stamp = markedAt
            ? `${pickup ? "Забрано" : "Доставлено"} в ${formatDriverClock(markedAt, "ru-RU")}`
            : ""
          return (
          <li
            key={stop.id}
            id={`route-stop-${stop.id}`}
            onDragOver={(event) => {
              event.preventDefault()
              setOverId(stop.id)
            }}
            onDrop={(event) => {
              event.preventDefault()
              const ids = droppedIds(event)
              if (ids.length > 0) moveGroupStops(ids, stop.id)
              setDraggingId(null)
              setOverId(null)
            }}
            style={
              lateFill.startsWith("#")
                ? { backgroundColor: lateFill }
                : lateFill || cardFill
                  ? { backgroundImage: lateFill || cardFill }
                  : undefined
            }
            className={`group rounded-lg border px-3 py-2 text-sm ${
              markedAt
                ? "border-emerald-400 bg-emerald-50"
                : moved
                  ? "border-indigo-300 bg-indigo-50"
                  : lateFill || cardFill
                    ? "text-neutral-950"
                    : cardBakery
                      ? `${BAKERY_COLOR[cardBakery]} text-neutral-950`
                      : pickup
                        ? "border-orange-300 bg-orange-50"
                        : ""
            } ${picked.includes(stop.id) ? "ring-2 ring-sky-700" : openId === stop.id ? "ring-2 ring-foreground/30" : ""} ${overId === stop.id && !lateFill ? "border-foreground bg-muted" : overId === stop.id ? "border-foreground" : ""} ${
              draggingId && groupDragIds(picked, draggingId).includes(stop.id) ? "opacity-50" : ""
            }`}
          >
            <div
              className="flex cursor-pointer items-start gap-3"
              title={stamp || undefined}
              onClick={(event) => {
                if (event.metaKey || event.ctrlKey) {
                  event.preventDefault()
                  togglePicked(stop.id)
                  return
                }
                setOpenId((current) => (current === stop.id ? null : stop.id))
                listRef.current?.focus({ preventScroll: true })
              }}
              onContextMenu={(event) => {
                if (!event.ctrlKey && !event.metaKey) return
                event.preventDefault()
                togglePicked(stop.id)
              }}
            >
            <button
              type="button"
              draggable
              onClick={(event) => {
                event.stopPropagation()
                if (event.metaKey || event.ctrlKey) togglePicked(stop.id)
              }}
              onContextMenu={(event) => {
                if (!event.ctrlKey && !event.metaKey) return
                event.preventDefault()
                event.stopPropagation()
                togglePicked(stop.id)
              }}
              onDragStart={(event) => {
                event.dataTransfer.effectAllowed = "move"
                const ids = groupDragIds(picked, stop.id)
                event.dataTransfer.setData("text/plain", ids.join("\n"))
                setDraggingId(stop.id)
              }}
              onDragEnd={() => {
                setDraggingId(null)
                setOverId(null)
              }}
              className={`flex shrink-0 cursor-grab items-center gap-2 rounded-md px-2 py-1 font-medium text-white active:cursor-grabbing ${
                markedAt ? "bg-emerald-700" : pickup ? "bg-orange-700" : moved ? "bg-indigo-700" : "bg-foreground"
              }`}
              aria-label={`Перетащить ${stop.number}, номер ${numbers[stop.id] ?? ""}`}
            >
              <span>{numbers[stop.id] ?? ""}</span>
              <span>{stop.number}</span>
            </button>
            <span className="min-w-0 flex-1">
              <span className="block font-medium">{stop.customer}</span>
              <span className="mt-0.5 block text-muted-foreground">
                {stop.address}
                {stop.phone ? ` · ${stop.phone}` : ""}
              </span>
            </span>
            {cardBakeries.length > 1 && !cardFill && openId !== stop.id ? (
              <span className="flex shrink-0 gap-1" aria-hidden>
                {cardBakeries.map((bakery) => (
                  <span key={bakery} className={`size-3 rounded-full ring-1 ring-black/10 ${BAKERY_COLOR[bakery]}`} />
                ))}
              </span>
            ) : null}
            {stamp ? (
              <span className="shrink-0 text-xs tabular-nums text-emerald-800">
                {formatDriverClock(markedAt, "ru-RU")}
              </span>
            ) : null}
            </div>
            {openId === stop.id ? (
              <StopContents
                lines={contents ? contents[stop.id] ?? [] : null}
                failed={contentsFailed}
                stamp={stamp}
                nextCustomer={plan.stops.slice(index + 1).some((item) => !item.id.startsWith("pick:"))}
                onNext={() => openRelative(1)}
                stopId={stop.id}
                day={plan.deliveryDate ?? ""}
                customer={stop.customer}
                onSaved={onCardsReload}
                onMoved={() => onStopMoved(stop.id)}
              />
            ) : null}
          </li>
          )
        })}
        <li
          onDragOver={(event) => {
            event.preventDefault()
            setOverId("return")
          }}
          onDrop={(event) => {
            event.preventDefault()
            const ids = droppedIds(event)
            if (ids.length > 0) moveGroupStops(ids, null)
            setDraggingId(null)
            setOverId(null)
          }}
          className={`rounded-lg border border-blue-300 bg-blue-50 px-3 py-2 text-sm ${overId === "return" ? "border-foreground" : ""}`}
        >
          <span className="font-medium">{plan.depotName}</span>
          <span className="mt-0.5 block text-muted-foreground">Возврат · {plan.depotAddress}</span>
        </li>
      </ol>
      {plan.skippedWithoutCoordinates > 0 ? (
        <p className="text-sm text-muted-foreground">
          Без координат пропущено: {plan.skippedWithoutCoordinates}.
        </p>
      ) : null}
    </div>
  )
}

function stopBakeries(lines: RouteCardLine[] | undefined): DriverBakery[] {
  return [...new Set(lines?.flatMap((line) => (line.bakery && !line.addition ? [line.bakery] : [])) ?? [])]
}

function stopCardBakery(
  stop: { id: string; customer: string },
  bakeries: DriverBakery[],
): DriverBakery | "" {
  if (bakeries.length === 1) return bakeries[0]
  if (bakeries.length > 1) return ""
  return stop.id.startsWith("pick:") ? bakeryFromName(stop.customer) : ""
}

function lineTone(line: RouteCardLine, index: number) {
  if (line.addition) return "bg-amber-300 text-neutral-950"
  if (line.bakery) return `${BAKERY_COLOR[line.bakery]} text-neutral-950`
  return index % 2 === 0 ? "bg-zinc-100" : "bg-white"
}

function StopContents({
  lines,
  failed,
  stamp,
  nextCustomer,
  onNext,
  stopId = "",
  day = "",
  customer = "",
  onSaved,
  onMoved,
}: {
  lines: RouteCardLine[] | null
  failed: boolean
  stamp: string
  nextCustomer: boolean
  onNext: () => void
  stopId?: string
  day?: string
  customer?: string
  onSaved?: () => void
  onMoved?: () => void
}) {
  const editable = stopId.startsWith("sub:") && Boolean(day) && Boolean(onSaved) && Boolean(onMoved)
  return (
    <div className="mt-2 flex flex-col gap-2 border-t pt-2">
      {stamp ? <p className="text-sm font-medium text-emerald-800">{stamp}</p> : null}
      {editable && lines !== null && !(failed && lines.length === 0) && onSaved && onMoved ? (
        <RouteStopEditor
          key={lines.map((line) => `${line.article}:${line.name}:${line.quantity}`).join("|")}
          stopId={stopId}
          day={day}
          customer={customer}
          lines={lines}
          onSaved={onSaved}
          onMoved={onMoved}
        />
      ) : lines === null ? (
        <p className="text-xs text-muted-foreground">Загрузка…</p>
      ) : failed && lines.length === 0 ? (
        <p className="text-xs text-destructive">Заказ не прочитался.</p>
      ) : lines.length === 0 ? (
        <p className="text-xs text-muted-foreground">В заказе нет позиций.</p>
      ) : (
        <ul className="flex flex-col">
          {lines.map((line, index) => {
            const additionHeading = line.addition && !lines[index - 1]?.addition
            return (
            <li key={`${line.name}|${index}`} className="flex flex-col gap-1">
              {additionHeading ? (
                <p className="rounded-md bg-amber-400 px-2 py-1 text-sm font-black tracking-wide text-neutral-950">Nachbestellung</p>
              ) : null}
              <div className={`flex items-center gap-3 rounded-md px-2 py-1.5 ${lineTone(line, index)}`}>
                {line.image ? (
                  <img src={line.image} alt="" className="size-12 shrink-0 rounded-md object-cover" />
                ) : (
                  <span className="block size-12 shrink-0 rounded-md bg-black/5" />
                )}
                <span className="min-w-0 flex-1 font-medium">{line.name}</span>
                <span className="shrink-0 tabular-nums">{line.quantity} шт.</span>
              </div>
            </li>
            )
          })}
        </ul>
      )}
      {nextCustomer ? (
        <button
          type="button"
          onClick={onNext}
          aria-label="Следующий клиент"
          className="flex h-9 w-full items-center justify-center rounded-lg border bg-background text-muted-foreground"
        >
          <ChevronDown className="size-4" />
        </button>
      ) : null}
    </div>
  )
}

function TourDayActions({
  stopId,
  day,
  customer,
  onDone,
}: {
  stopId: string
  day: string
  customer: string
  onDone: () => void
}) {
  const router = useRouter()
  const [nextDay, setNextDay] = useState("")
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  async function run(date: string | null) {
    setBusy(true)
    setMessage(null)
    const result = await rescheduleTourStop(stopId, date)
    setBusy(false)
    if (!result.ok) {
      setMessage(result.error)
      return
    }
    onDone()
    router.refresh()
  }

  return (
    <div className="mt-2 flex flex-col gap-2 pl-7">
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="date"
          value={nextDay}
          aria-label={`Новая дата для ${customer}`}
          onChange={(event) => setNextDay(event.target.value)}
          className="h-8 rounded-lg border border-input bg-background px-2 text-sm"
        />
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={busy || !nextDay || nextDay === day}
          onClick={() => void run(nextDay)}
        >
          Перенести
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={busy}
          onClick={() => {
            if (
              !window.confirm(
                `Убрать ${customer} из тура ${formatDeliveryDay(day)}? В другие дни абонемент останется.`,
              )
            ) {
              return
            }
            void run(null)
          }}
        >
          Убрать из тура
        </Button>
      </div>
      {message ? <p className="text-xs text-destructive">{message}</p> : null}
    </div>
  )
}

function WebsiteTourAction({
  orderId,
  day,
  customer,
  onDone,
}: {
  orderId: string
  day: string
  customer: string
  onDone: () => void
}) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const when = formatDeliveryDay(day)

  async function remove() {
    if (!window.confirm(`Убрать ${customer} из тура${when ? ` ${when}` : ""}? В списке заказов он останется, в эту доставку не войдёт.`)) {
      return
    }
    setBusy(true)
    setMessage(null)
    const result = await removeWebsiteOrderFromTour(orderId)
    setBusy(false)
    if (!result.ok) {
      setMessage(result.error)
      return
    }
    onDone()
    router.refresh()
  }

  return (
    <div className="mt-2 flex flex-col gap-2 pl-7">
      <div>
        <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => void remove()}>
          Убрать из тура
        </Button>
      </div>
      {message ? <p className="text-xs text-destructive">{message}</p> : null}
    </div>
  )
}
