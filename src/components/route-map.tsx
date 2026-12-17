"use client"

import { useEffect, useMemo, useState } from "react"
import L from "leaflet"

import { osrmDrivingPath } from "@/lib/osrm"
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

function markerIcon(point: RouteMapPoint, shift: [number, number] = [0, 0]) {
  const size = point.kind === "home" || point.kind === "depot" ? 34 : 28
  const background = routeMarkerColor(point)
  const color = point.kind === "postal" ? "#1c1917" : "#fff"

  return L.divIcon({
    className: "route-marker",
    iconSize: [size, size],
    iconAnchor: [size / 2 - shift[0], size / 2 - shift[1]],
    html: `<span style="display:flex;height:${size}px;width:${size}px;align-items:center;justify-content:center;border-radius:9999px;background:${background};color:${color};font:600 12px/1 sans-serif;box-shadow:0 1px 4px rgb(0 0 0 / 35%)">${point.label}</span>`,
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
  const [replacement, setReplacement] = useState<{
    signature: string
    line: Array<[number, number]>
  } | null>(null)
  const needsRoad = path.length <= points.length + 1

  useEffect(() => {
    if (!needsRoad) return
    let cancelled = false
    osrmDrivingPath(path)
      .then((road) => {
        if (!cancelled && road) setReplacement({ signature, line: road })
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [needsRoad, path, signature])

  const line = !needsRoad || replacement?.signature !== signature ? path : replacement.line

  return (
    <Polyline
      positions={line}
      smoothFactor={0}
      pathOptions={{ color, weight: 5, opacity: 0.95 }}
    />
  )
}

function FitToPoints({ points }: { points: RouteMapPoint[] }) {
  const map = useMap()
  const signature = useMemo(
    () =>
      points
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
}: {
  points: RouteMapPoint[]
  onReorder?: (fromId: string, toId: string) => void
}) {
  const map = useMap()
  const spread = markerSpread(points)
  return points.map((point) => {
    const draggable = Boolean(onReorder) && point.kind === "stop" && /^\d+$/.test(point.label)
    return (
      <Marker
        key={`${point.id}-${point.label}`}
        position={[point.latitude, point.longitude]}
        icon={markerIcon(point, spread.get(point.id))}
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
    map.touchZoom.disable()
    map.scrollWheelZoom.disable()
    map.getContainer().style.touchAction = "pan-y"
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
}: {
  points: RouteMapPoint[]
  path: Array<[number, number]>
  onReorder?: (fromId: string, toId: string) => void
  className?: string
  interactive?: boolean
  lineColor?: string
}) {
  const center = points[0] ?? {
    latitude: 50.7475055,
    longitude: 6.15996,
  }

  return (
    <div className={`isolate overflow-hidden rounded-lg border ${interactive ? "touch-none" : "touch-pan-y"} ${className ?? "h-[32rem]"}`}>
      <style>
        {interactive
          ? ".route-marker{background:transparent;border:none}"
          : ".route-marker{background:transparent;border:none}.leaflet-container,.leaflet-container.leaflet-touch-drag,.leaflet-container.leaflet-touch-zoom,.leaflet-container.leaflet-touch-drag.leaflet-touch-zoom{touch-action:pan-y pinch-zoom !important}.leaflet-container img.leaflet-tile{mix-blend-mode:normal !important}"}
      </style>
      <MapContainer
        center={[center.latitude, center.longitude]}
        zoom={12}
        className="h-full w-full"
        dragging={interactive}
        touchZoom={interactive}
        scrollWheelZoom={interactive}
        tapHold={false}
      >
        {interactive ? null : <ReleasePageScroll />}
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <FitToPoints points={points} />
        {path.length > 1 ? <RoadLine points={points} path={path} color={lineColor} /> : null}
        <Pins points={points} onReorder={onReorder} />
      </MapContainer>
    </div>
  )
}
