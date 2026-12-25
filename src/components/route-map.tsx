"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import L from "leaflet"

import { DRIVER_STOP_MAP_RESTORE } from "@/lib/confirm-too-far"
import { driverMarkAnchor } from "@/lib/driver-mark-center"
import { DRIVER_MAP_HOME_ZOOM, DRIVER_MAP_RECENTER, mapHomeView } from "@/lib/driver-map-recenter"
import { osrmDrivingPath } from "@/lib/osrm"
import { followDriverCenter, keepRoadLine, pathIsStraight, routeHoldKey } from "@/lib/route-line"
import {
  MapContainer,
  Marker,
  Polyline,
  Popup,
  TileLayer,
  useMap,
} from "react-leaflet"
import "leaflet/dist/leaflet.css"

export type RouteMapPoint = {
  id: string
  latitude: number
  longitude: number
  kind: "depot" | "stop" | "home" | "pickup" | "postal"
  label: string
  title: string
  detail: string
  done?: boolean
  moved?: boolean
}

export function routeMarkerColor(point: Pick<RouteMapPoint, "kind" | "done" | "moved">) {
  if (point.done) return "#047857"
  if (point.moved) return "#4338ca"
  if (point.kind === "postal") return "#FFCC00"
  if (point.kind === "pickup") return "#c2410c"
  if (point.kind === "home") return "#1d4ed8"
  if (point.kind === "depot") return "#b45309"
  return "#171717"
}

export function placeKey(point: { latitude: number; longitude: number }) {
  return `${point.latitude.toFixed(5)},${point.longitude.toFixed(5)}`
}

export function markerSpread(
  points: Array<{ id: string; latitude: number; longitude: number; kind?: string }>,
) {
  const groups = new Map<string, typeof points>()
  for (const point of points) {
    if (point.kind === "home" || point.kind === "depot") continue
    const key = placeKey(point)
    const list = groups.get(key) ?? []
    list.push(point)
    groups.set(key, list)
  }
  const offsets = new Map<string, [number, number]>()
  for (const group of groups.values()) {
    if (group.length < 2) continue
    const step = 30
    const width = (group.length - 1) * step
    group.forEach((point, index) => {
      offsets.set(point.id, [index * step - width / 2, 0])
    })
  }
  return offsets
}

function markerIcon(point: RouteMapPoint, shift: [number, number] = [0, 0], rotation = 0) {
  const upright = rotation ? `transform:rotate(${-rotation}deg);` : ""
  if (point.id === "driver") {
    const size = 36
    const box = 64
    const anchor = driverMarkAnchor(rotation, box)
    const outline =
      "drop-shadow(0 0 1px #fff) drop-shadow(0 0 2px #fff) drop-shadow(0 0 3px #fff) drop-shadow(0 1px 2px rgb(0 0 0 / 45%))"
    const halo =
      "radial-gradient(circle, #3a3d42 0%, #3a3d42 38%, rgb(58 61 66 / 62%) 58%, rgb(58 61 66 / 0%) 78%)"
    return L.divIcon({
      className: "route-marker",
      iconSize: [box, box],
      iconAnchor: [anchor[0] - shift[0], anchor[1] - shift[1]],
      html: `<span data-driver-mark-outline="" data-driver-mark-halo="" data-driver-mark-offset="" style="display:flex;width:${box}px;height:${box}px;align-items:center;justify-content:center;border-radius:9999px;background:${halo};${upright}"><img data-driver-mark="" src="/brand/brotli-mark.png" alt="" width="${size}" height="${size}" style="display:block;width:${size}px;height:${size}px;object-fit:contain;filter:${outline}" /></span>`,
    })
  }
  const size = point.kind === "home" || point.kind === "depot" ? 34 : 28
  const background = routeMarkerColor(point)
  const color = point.kind === "postal" ? "#1c1917" : "#fff"

  return L.divIcon({
    className: "route-marker",
    iconSize: [size, size],
    iconAnchor: [size / 2 - shift[0], size / 2 - shift[1]],
    html: `<span style="display:flex;height:${size}px;width:${size}px;align-items:center;justify-content:center;border-radius:9999px;background:${background};color:${color};font:600 12px/1 sans-serif;box-shadow:0 1px 4px rgb(0 0 0 / 35%);${upright}">${point.label}</span>`,
  })
}

function RoadLine({
  points,
  path,
  color,
}: {
  points: RouteMapPoint[]
  path: Array<[number, number]>
  color: string
}) {
  const signature = useMemo(() => path.map((point) => point.join("@")).join("|"), [path])
  const holdKey = routeHoldKey(points)
  const [replacement, setReplacement] = useState<{
    key: string
    line: Array<[number, number]>
  } | null>(null)
  const needsRoad = pathIsStraight(path.length, points.length)

  useEffect(() => {
    if (!needsRoad) {
      setReplacement({ key: holdKey, line: path })
      return
    }
    let cancelled = false
    osrmDrivingPath(path)
      .then((road) => {
        if (!cancelled && road) setReplacement({ key: holdKey, line: road })
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [holdKey, needsRoad, path, signature])

  const line = keepRoadLine(replacement, path, points.length, holdKey)

  return (
    <Polyline
      positions={line}
      smoothFactor={0}
      pathOptions={{ color, weight: 3, opacity: 0.95 }}
    />
  )
}

function FollowDriver({ at }: { at: { latitude: number; longitude: number } }) {
  const map = useMap()
  const fitted = useRef(false)

  useEffect(() => {
    const center = followDriverCenter(at)
    if (!center) return
    map.invalidateSize()
    if (!fitted.current) {
      fitted.current = true
      map.setView(center, Math.max(map.getZoom(), DRIVER_MAP_HOME_ZOOM), { animate: true })
      return
    }
    map.panTo(center, { animate: true })
  }, [map, at.latitude, at.longitude])

  return null
}

function RecenterHome({ follow }: { follow: { latitude: number; longitude: number } | null }) {
  const map = useMap()

  useEffect(() => {
    const reset = () => {
      const home = mapHomeView(follow)
      map.invalidateSize()
      if (home) {
        map.setView([home.latitude, home.longitude], home.zoom, { animate: true })
        return
      }
      map.setZoom(DRIVER_MAP_HOME_ZOOM, { animate: true })
    }
    window.addEventListener(DRIVER_MAP_RECENTER, reset)
    return () => window.removeEventListener(DRIVER_MAP_RECENTER, reset)
  }, [map, follow?.latitude, follow?.longitude])

  return null
}

function FitMapSize() {
  const map = useMap()

  useEffect(() => {
    const node = map.getContainer()
    const fit = () => map.invalidateSize()
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(node)
    window.addEventListener(DRIVER_STOP_MAP_RESTORE, fit)
    return () => {
      observer.disconnect()
      window.removeEventListener(DRIVER_STOP_MAP_RESTORE, fit)
    }
  }, [map])

  return null
}

function FitToPoints({ points }: { points: RouteMapPoint[] }) {
  const map = useMap()
  const signature = useMemo(
    () =>
      points
        .filter((point) => point.id !== "driver")
        .map((point) => `${point.latitude}@${point.longitude}`)
        .sort()
        .join("|"),
    [points],
  )

  useEffect(() => {
    const positions = signature
      .split("|")
      .filter(Boolean)
      .map((part) => {
        const [latitude, longitude] = part.split("@")
        return [Number(latitude), Number(longitude)] as [number, number]
      })
    if (positions.length === 0) return
    map.invalidateSize()
    map.fitBounds(L.latLngBounds(positions).pad(0.25), {
      animate: false,
      maxZoom: 13,
    })
  }, [map, signature])

  return null
}

function isRoutePin(point: RouteMapPoint) {
  return (point.kind === "stop" || point.kind === "pickup") && /^\d+$/.test(point.label)
}

function Pins({
  points,
  onReorder,
  rotation = 0,
}: {
  points: RouteMapPoint[]
  onReorder?: (fromId: string, toId: string) => void
  rotation?: number
}) {
  const map = useMap()
  const spread = markerSpread(points)
  return points.map((point) => {
    const draggable = Boolean(onReorder) && point.kind === "stop" && /^\d+$/.test(point.label)
    return (
      <Marker
        key={`${point.id}-${point.label}-${rotation}`}
        position={[point.latitude, point.longitude]}
        icon={markerIcon(point, spread.get(point.id), rotation)}
        title={point.done ? point.detail : undefined}
        draggable={draggable}
        eventHandlers={
          draggable
            ? {
                dragend: (event) => {
                  const marker = event.target as L.Marker
                  const at = marker.getLatLng()
                  const here = map.latLngToContainerPoint(at)
                  const origin = map.latLngToContainerPoint([point.latitude, point.longitude])
                  if (Math.hypot(here.x - origin.x, here.y - origin.y) <= 12) {
                    marker.setLatLng([point.latitude, point.longitude])
                    return
                  }
                  let best: { id: string; distance: number } | null = null
                  for (const other of points) {
                    if (other.id === point.id || !isRoutePin(other) || placeKey(other) === placeKey(point)) continue
                    const place = map.latLngToContainerPoint([other.latitude, other.longitude])
                    const distance = Math.hypot(place.x - here.x, place.y - here.y)
                    if (!best || distance < best.distance) best = { id: other.id, distance }
                  }
                  marker.setLatLng([point.latitude, point.longitude])
                  if (best && best.distance <= 64 && onReorder) onReorder(point.id, best.id)
                },
              }
            : undefined
        }
      >
        <Popup>
          <span className="font-medium">{point.title}</span>
          <span className="mt-1 block">{point.detail}</span>
        </Popup>
      </Marker>
    )
  })
}

function ReleasePageScroll() {
  const map = useMap()
  useEffect(() => {
    map.dragging.disable()
    map.touchZoom.enable()
    map.scrollWheelZoom.disable()
    map.getContainer().style.touchAction = "pan-y pinch-zoom"
  }, [map])
  return null
}

export function RouteMap({
  points,
  path,
  onReorder,
  className,
  interactive = true,
  lineColor = "#171717",
  leg = "",
  eta = "",
  etaMeters = "",
  rotation = 0,
  follow = null,
  pageScroll = false,
  otherPaths = [],
  onTilesReady,
}: {
  points: RouteMapPoint[]
  path: Array<[number, number]>
  onReorder?: (fromId: string, toId: string) => void
  className?: string
  interactive?: boolean
  lineColor?: string
  leg?: string
  eta?: string
  etaMeters?: string
  rotation?: number
  follow?: { latitude: number; longitude: number } | null
  pageScroll?: boolean
  otherPaths?: Array<Array<[number, number]>>
  onTilesReady?: () => void
}) {
  const yieldScroll = pageScroll || !interactive || Boolean(follow) || rotation !== 0
  const followed = followDriverCenter(follow)
  const center = followed
    ? { latitude: followed[0], longitude: followed[1] }
    : (points[0] ?? {
        latitude: 50.7475055,
        longitude: 6.15996,
      })

  return (
    <div className={`relative isolate overflow-hidden rounded-lg border ${yieldScroll ? "touch-pan-y" : "touch-none"} ${className ?? "h-[32rem]"}`}>
      {leg || eta || etaMeters ? (
        <div className="pointer-events-none absolute left-2 top-2 z-[500] flex flex-col items-start gap-1">
          {leg ? (
            <p data-route-leg="" className="rounded-md bg-white px-2 py-1 text-sm font-semibold text-neutral-950 shadow">
              {leg}
            </p>
          ) : null}
          {eta || etaMeters ? (
            <p data-route-eta="" className="rounded-md bg-white px-2 py-1 text-sm font-semibold text-neutral-950 shadow">
              {eta}
              {eta && etaMeters ? " · " : ""}
              {etaMeters ? <span data-route-eta-meters="">{etaMeters}</span> : null}
            </p>
          ) : null}
        </div>
      ) : null}
      <style>
        {yieldScroll
          ? ".route-marker{background:transparent;border:none}.leaflet-container,.leaflet-container.leaflet-touch-drag,.leaflet-container.leaflet-touch-zoom,.leaflet-container.leaflet-touch-drag.leaflet-touch-zoom{touch-action:pan-y pinch-zoom !important}.leaflet-container img.leaflet-tile{mix-blend-mode:normal !important}"
          : ".route-marker{background:transparent;border:none}"}
      </style>
      <div
        data-map-rotation={rotation}
        className="h-full w-full"
        style={
          rotation
            ? { transform: `rotate(${rotation}deg) scale(1.45)`, transformOrigin: "center center" }
            : undefined
        }
      >
      <MapContainer
        center={[center.latitude, center.longitude]}
        zoom={12}
        className="h-full w-full"
        dragging={interactive && rotation === 0 && !follow}
        touchZoom={interactive}
        scrollWheelZoom={interactive}
        tapHold={false}
      >
        {yieldScroll ? <ReleasePageScroll /> : null}
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://tile.openstreetmap.de/{z}/{x}/{y}.png"
          eventHandlers={onTilesReady ? { load: onTilesReady } : undefined}
        />
        <FitMapSize />
        {follow ? <FollowDriver at={follow} /> : null}
        {follow ? null : <FitToPoints points={points} />}
        <RecenterHome follow={follow} />
        {otherPaths.map((line, index) =>
          line.length > 1 ? (
            <Polyline
              key={`alt-${index}`}
              positions={line}
              pathOptions={{ color: "#64748b", weight: 4, opacity: 0.7 }}
            />
          ) : null,
        )}
        {path.length > 1 ? <RoadLine points={points} path={path} color={lineColor} /> : null}
        <Pins points={points} onReorder={onReorder} rotation={rotation} />
      </MapContainer>
      </div>
    </div>
  )
}
