"use client"

import { useEffect, useRef, useState } from "react"
import mapboxgl, { type GeoJSONSource } from "mapbox-gl"
import "mapbox-gl/dist/mapbox-gl.css"

import { markerSpread, placeKey, routeMarkerColor, type RouteMapPoint } from "@/components/route-map"

function popupContent(point: RouteMapPoint) {
  const node = document.createElement("div")
  const title = document.createElement("strong")
  title.textContent = point.title
  const detail = document.createElement("div")
  detail.textContent = point.detail
  node.append(title, detail)
  return node
}

function markerElement(point: RouteMapPoint, draggable: boolean) {
  const size = point.kind === "home" || point.kind === "depot" ? 34 : 28
  const disk = document.createElement("div")
  disk.textContent = point.label
  if (point.done) disk.title = point.detail
  disk.style.cssText = [
    "display:flex",
    `height:${size}px`,
    `width:${size}px`,
    "align-items:center",
    "justify-content:center",
    "border-radius:9999px",
    `background:${routeMarkerColor(point)}`,
    `color:${point.kind === "postal" ? "#1c1917" : "#fff"}`,
    "font:600 12px/1 sans-serif",
    "box-shadow:0 1px 4px rgb(0 0 0 / 35%)",
  ].join(";")
  if (!draggable) return disk
  const element = document.createElement("div")
  element.dataset.stopId = point.id
  element.style.cssText = "padding:12px;cursor:grab;touch-action:none;"
  element.append(disk)
  return element
}

function isRoutePin(point: RouteMapPoint) {
  return (point.kind === "stop" || point.kind === "pickup") && /^\d+$/.test(point.label)
}

function nearestPin(
  map: mapboxgl.Map,
  lngLat: mapboxgl.LngLat,
  points: RouteMapPoint[],
  fromId: string,
  from: RouteMapPoint,
) {
  const here = map.project(lngLat)
  let best: { id: string; distance: number } | null = null
  for (const point of points) {
    if (point.id === fromId || !isRoutePin(point) || placeKey(point) === placeKey(from)) continue
    const at = map.project([point.longitude, point.latitude])
    const distance = Math.hypot(at.x - here.x, at.y - here.y)
    if (!best || distance < best.distance) best = { id: point.id, distance }
  }
  return best && best.distance <= 64 ? best.id : null
}

export function MapboxRouteMap({
  token,
  points,
  path,
  onReorder,
}: {
  token: string
  points: RouteMapPoint[]
  path: Array<[number, number]>
  onReorder?: (fromId: string, toId: string) => void
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<mapboxgl.Map | null>(null)
  const markersRef = useRef<mapboxgl.Marker[]>([])
  const fittedRef = useRef("")
  const reorderRef = useRef(onReorder)
  const [ready, setReady] = useState(false)
  reorderRef.current = onReorder

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    mapboxgl.accessToken = token
    const map = new mapboxgl.Map({
      container,
      style: "mapbox://styles/mapbox/streets-v12",
      center: [6.15996, 50.7475055],
      zoom: 11,
    })
    map.addControl(
      new mapboxgl.NavigationControl({ showCompass: false }),
      "top-left",
    )
    mapRef.current = map
    map.on("load", () => setReady(true))

    return () => {
      markersRef.current.forEach((marker) => marker.remove())
      markersRef.current = []
      map.remove()
      mapRef.current = null
      setReady(false)
    }
  }, [token])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready) return

    const paintTarget = (id: string | null) => {
      for (const marker of markersRef.current) {
        const element = marker.getElement()
        const active = id != null && element.dataset.stopId === id
        element.style.outline = active ? "3px solid #ea580c" : ""
        element.style.outlineOffset = active ? "2px" : ""
        element.style.borderRadius = active ? "9999px" : ""
      }
    }

    const spread = markerSpread(points)
    markersRef.current.forEach((marker) => marker.remove())
    markersRef.current = points.map((point) => {
      const draggable = Boolean(reorderRef.current) && point.kind === "stop" && /^\d+$/.test(point.label)
      const element = markerElement(point, draggable)
      const marker = new mapboxgl.Marker({ element, draggable, offset: spread.get(point.id) ?? [0, 0] })
        .setLngLat([point.longitude, point.latitude])
        .setPopup(
          new mapboxgl.Popup({ offset: 16 }).setDOMContent(popupContent(point)),
        )
        .addTo(map)
      if (!draggable) return marker
      let start: mapboxgl.LngLat | null = null
      marker.on("dragstart", () => {
        start = marker.getLngLat()
        element.style.zIndex = "30"
        element.style.cursor = "grabbing"
        if (marker.getPopup()?.isOpen()) marker.togglePopup()
      })
      marker.on("drag", () => {
        paintTarget(nearestPin(map, marker.getLngLat(), points, point.id, point))
      })
      marker.on("dragend", () => {
        const end = marker.getLngLat()
        const moved = start
          ? Math.hypot(map.project(end).x - map.project(start).x, map.project(end).y - map.project(start).y) > 12
          : false
        const target = moved ? nearestPin(map, end, points, point.id, point) : null
        marker.setLngLat([point.longitude, point.latitude])
        element.style.zIndex = ""
        element.style.cursor = "grab"
        paintTarget(null)
        if (target) reorderRef.current?.(point.id, target)
      })
      return marker
    })

    const data: GeoJSON.Feature<GeoJSON.LineString> = {
      type: "Feature",
      properties: {},
      geometry: {
        type: "LineString",
        coordinates: path,
      },
    }
    const source = map.getSource("route")
    if (source) {
      ;(source as GeoJSONSource).setData(data)
    } else if (path.length > 1) {
      map.addSource("route", { type: "geojson", data })
      map.addLayer({
        id: "route",
        type: "line",
        source: "route",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": "#171717",
          "line-width": 4,
          "line-opacity": 0.85,
        },
      })
    }

    const signature = points
      .map((point) => `${point.latitude}@${point.longitude}`)
      .sort()
      .join("|")
    if (points.length > 0 && fittedRef.current !== signature) {
      fittedRef.current = signature
      const bounds = new mapboxgl.LngLatBounds()
      for (const point of points) {
        bounds.extend([point.longitude, point.latitude])
      }
      map.fitBounds(bounds, { padding: 48, maxZoom: 13, animate: false })
    }
  }, [points, path, ready])

  return <div ref={containerRef} className="h-[32rem] w-full" />
}
