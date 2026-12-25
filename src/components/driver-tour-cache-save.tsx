"use client"

import { useEffect } from "react"

import { saveDriverTourSnapshot } from "@/lib/driver-tour-cache"

export function DriverTourCacheSave({
  day,
  stops,
}: {
  day: string
  stops: Array<{ id: string; customer: string; address: string }>
}) {
  useEffect(() => {
    document.body.setAttribute("data-driver-tour-open", "ready")
    saveDriverTourSnapshot({
      day,
      stops: stops.map((stop) => ({
        id: stop.id,
        customer: stop.customer,
        address: stop.address,
      })),
    })
  }, [day, stops])
  return null
}
