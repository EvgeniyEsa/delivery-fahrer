"use client"

import { useEffect, useState } from "react"

import { driverCrashHome } from "@/lib/driver-crash-home"

export default function GlobalError({
  retry,
}: {
  error: unknown
  retry: () => void
}) {
  const [driver, setDriver] = useState(false)
  useEffect(() => {
    setDriver(driverCrashHome(window.location.pathname))
  }, [])
  return (
    <html lang="ru">
      <body style={{ margin: 0, minHeight: "100vh", background: "#fafafa", color: "#18181b", fontFamily: "sans-serif" }}>
        <main style={{ maxWidth: 420, margin: "0 auto", padding: "48px 20px", display: "flex", flexDirection: "column", gap: 16 }}>
          <h1 style={{ fontSize: 24, margin: 0 }}>{driver ? "Маршрут не открылся" : "Seite konnte nicht geladen werden"}</h1>
          <p style={{ margin: 0, lineHeight: 1.4 }}>
            {driver ? "Нажми кнопку, маршрут откроется снова." : "Bitte neu laden."}
          </p>
          <button
            type="button"
            onClick={() => {
              if (driverCrashHome(window.location.pathname)) window.location.assign("/driver")
              else retry()
            }}
            style={{ height: 48, border: 0, borderRadius: 12, background: "#18181b", color: "#fff", fontSize: 16 }}
          >
            {driver ? "Открыть маршрут" : "Neu laden"}
          </button>
        </main>
      </body>
    </html>
  )
}
