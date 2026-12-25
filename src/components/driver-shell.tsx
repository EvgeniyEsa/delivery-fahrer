"use client"

import { useEffect, useState } from "react"

import { DriverFaviconSpin } from "@/components/driver-favicon-spin"
import { readDriverTourSnapshot, type DriverTourSnapshot } from "@/lib/driver-tour-cache"

export function DriverShell() {
  const [cached, setCached] = useState<DriverTourSnapshot | null>(null)

  useEffect(() => {
    const snapshot = readDriverTourSnapshot()
    setCached(snapshot)
  }, [])

  return (
    <div data-driver-shell="" className="flex flex-col gap-4" aria-busy="true" aria-live="polite">
      <DriverFaviconSpin />
      <div className="rounded-xl bg-card p-3 ring-1 ring-foreground/10">
        <p className="text-sm font-medium text-muted-foreground">Загрузка тура</p>
        <div className="mt-2 h-7 w-40 rounded-md bg-muted" />
        <div className="mt-2 h-4 w-56 rounded-md bg-muted" />
      </div>
      <section className="rounded-xl bg-card p-3 ring-1 ring-foreground/10">
        <button
          type="button"
          data-driver-days-toggle=""
          aria-expanded={false}
          disabled
          className="flex w-full items-center justify-between gap-3 text-left"
        >
          <h2 className="text-lg font-semibold">Arbeitstage</h2>
          <span className="text-xl text-muted-foreground" aria-hidden>
            ▾
          </span>
        </button>
        <div className="mt-2 h-4 w-64 rounded-md bg-muted" />
      </section>
      {cached?.stops.length ? (
        <ul data-driver-cached-tour="" className="flex flex-col gap-2">
          {cached.stops.map((row) => (
            <li key={row.id} className="rounded-xl bg-card px-3 py-2 ring-1 ring-foreground/10">
              <p className="text-sm font-medium">{row.customer}</p>
              {row.address ? <p className="truncate text-xs text-muted-foreground">{row.address}</p> : null}
            </li>
          ))}
        </ul>
      ) : (
        <div data-driver-skeleton="" className="flex flex-col gap-2">
          <div className="h-16 rounded-xl bg-card ring-1 ring-foreground/10" />
          <div className="h-16 rounded-xl bg-muted" />
          <div className="h-16 rounded-xl bg-card ring-1 ring-foreground/10" />
        </div>
      )}
    </div>
  )
}
