"use client"

import dynamic from "next/dynamic"

import type { RouteMapPoint } from "@/components/route-map"

const OverviewMap = dynamic(
  () => import("@/components/route-map").then((mod) => mod.RouteMap),
  {
    ssr: false,
    loading: () => <div className="h-72 rounded-lg border bg-card" />,
  },
)

export function DriverOverview({
  points,
  path,
}: {
  points: RouteMapPoint[]
  path: Array<[number, number]>
}) {
  if (points.length < 2) return null
  return <OverviewMap points={points} path={path} className="h-72" interactive={false} lineColor="#1d4ed8" />
}
