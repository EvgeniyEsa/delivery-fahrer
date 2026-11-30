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
  kind: "depot" | "stop" | "home" | "pickup"
  label: string
  title: string
  detail: string
}

export function routeMarkerColor(kind: RouteMapPoint["kind"]) {
  if (kind === "pickup") return "#c2410c"
  if (kind === "home") return "#1d4ed8"
  if (kind === "depot") return "#b45309"
  return "#171717"
}

function markerIcon(point: RouteMapPoint) {
  const size = point.kind === "stop" || point.kind === "pickup" ? 28 : 34
  const background = routeMarkerColor(point.kind)

  return L.divIcon({
    className: "route-marker",
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `<span style="display:flex;height:${size}px;width:${size}px;align-items:center;justify-content:center;border-radius:9999px;background:${background};color:#fff;font:600 12px/1 sans-serif;box-shadow:0 1px 4px rgb(0 0 0 / 35%)">${point.label}</span>`,
  })
}

function RoadLine({
  points,
  path,
}: {
  points: RouteMapPoint[]
  path: Array<[number, number]>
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
      pathOptions={{ color: "#171717", weight: 4, opacity: 0.9 }}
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
  className,
  interactive = true,
}: {
  points: RouteMapPoint[]
  path: Array<[number, number]>
  className?: string
  interactive?: boolean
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
        {path.length > 1 ? <RoadLine points={points} path={path} /> : null}
        {points.map((point) => (
          <Marker
            key={`${point.id}-${point.label}`}
            position={[point.latitude, point.longitude]}
            icon={markerIcon(point)}
          >
            <Popup>
              <span className="font-medium">{point.title}</span>
              <span className="mt-1 block">{point.detail}</span>
            </Popup>
          </Marker>
        ))}
      </MapContainer>
    </div>
  )
}
