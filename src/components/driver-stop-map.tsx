"use client"

import { useEffect, useRef, useState } from "react"
import dynamic from "next/dynamic"

import type { RouteMapPoint } from "@/components/route-map"
import { useDriverPhrase } from "@/components/driver-prefs"
import { DRIVER_MAP_RECENTER } from "@/lib/driver-map-recenter"
import { osrmDrivingRoutes } from "@/lib/osrm"
import { rankRoutesByDistance } from "@/lib/route-choice"
import { driverHeading, keepRoadLine, mapRotation } from "@/lib/route-line"

const StopRouteMap = dynamic(
  () => import("@/components/route-map").then((mod) => mod.RouteMap),
  {
    ssr: false,
    loading: () => <div className="h-full rounded-lg border bg-card" />,
  },
)

export function DriverStopMap({
  stopId,
  label,
  title,
  detail,
  latitude,
  longitude,
}: {
  stopId: string
  label: string
  title: string
  detail: string
  latitude: number | null
  longitude: number | null
}) {
  const [here, setHere] = useState<{ latitude: number; longitude: number } | null>(null)
  const [heading, setHeading] = useState<number | null>(null)
  const [road, setRoad] = useState<{ key: string; line: Array<[number, number]> } | null>(null)
  const previous = useRef<[number, number] | null>(null)
  const { t } = useDriverPhrase()

  useEffect(() => {
    if (!navigator.geolocation) return
    const watch = navigator.geolocation.watchPosition(
      (position) => {
        const current: [number, number] = [position.coords.latitude, position.coords.longitude]
        const nextHeading = driverHeading({
          heading: position.coords.heading,
          previous: previous.current,
          current,
        })
        if (nextHeading != null) setHeading(nextHeading)
        previous.current = current
        setHere({ latitude: current[0], longitude: current[1] })
      },
      () => {},
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 },
    )
    return () => navigator.geolocation.clearWatch(watch)
  }, [])

  useEffect(() => {
    if (!here || latitude == null || longitude == null) return
    let cancelled = false
    osrmDrivingRoutes([
      [here.latitude, here.longitude],
      [latitude, longitude],
    ])
      .then((routes) => {
        if (cancelled) return
        const line = rankRoutesByDistance(routes)[0]?.line
        if (line) setRoad({ key: stopId, line })
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [stopId, here, latitude, longitude])

  const points: RouteMapPoint[] =
    latitude == null || longitude == null
      ? []
      : [
    ...(here
      ? [
          {
            id: "driver",
            latitude: here.latitude,
            longitude: here.longitude,
            kind: "depot" as const,
            label: "•",
            title: "Fahrer",
            detail: "",
          },
        ]
      : []),
    {
      id: stopId,
      latitude,
      longitude,
      kind: "stop",
      label,
      title,
      detail,
    },
  ]
  const straight = points.map((point) => [point.latitude, point.longitude] as [number, number])
  const path = keepRoadLine(road, straight, points.length, stopId)
  const rotation = mapRotation("heading", heading)

  if (latitude == null || longitude == null) return null

  return (
    <div data-driver-stop-map="" data-map-heading="heading" className="relative h-full overflow-hidden rounded-lg">
      <StopRouteMap
        points={points}
        path={path}
        className="h-full"
        interactive
        pageScroll
        lineColor="#1d4ed8"
        rotation={rotation}
        follow={here}
      />
      <div className="pointer-events-none absolute inset-0 z-[600] flex items-center justify-center">
        <button
          type="button"
          data-map-recenter=""
          className="pointer-events-auto absolute left-1/2 top-1/2 min-h-11 -translate-x-1/2 -translate-y-1/2 rounded-md bg-white px-3 py-2 text-sm font-semibold text-neutral-950 shadow"
          onClick={() => window.dispatchEvent(new Event(DRIVER_MAP_RECENTER))}
        >
          {t("mapRecenter")}
        </button>
      </div>
    </div>
  )
}
