"use client"

import { mapsDirection, openMaps } from "@/lib/tour-leg"

export const goButtonClass =
  "inline-flex h-12 w-full items-center justify-center rounded-lg bg-blue-200 text-base font-semibold text-blue-950 hover:bg-blue-300"

export function MapGo({ destination }: { destination: string }) {
  if (!destination) return null
  return (
    <a
      data-go=""
      className={goButtonClass}
      href={mapsDirection(destination)}
      onClick={(event) => {
        event.preventDefault()
        openMaps(destination)
      }}
    >
      Go
    </a>
  )
}
