"use client"

import { DriverShell } from "@/components/driver-shell"

export default function DriverLoading() {
  if (typeof document !== "undefined" && document.body.getAttribute("data-driver-tour-open") === "ready") {
    return null
  }
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-4 bg-background px-4 py-5">
      <DriverShell />
    </main>
  )
}
