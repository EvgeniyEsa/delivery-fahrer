"use client"

import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"

import { beginDriverDay, saveMeterPhoto } from "@/app/driver/actions"
import { useDriverPhrase } from "@/components/driver-prefs"
import { rememberFuelShot } from "@/lib/driver-day-device"
import { METER_MAX, measureFromText } from "@/lib/driver-pay-math"

const STARTED_KEY = "driver-day-started"

function berlinDay(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Berlin",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date)
}

export function rememberDriverStart(day = berlinDay()) {
  try {
    localStorage.setItem(STARTED_KEY, day)
  } catch {
    // The phone can still ask the server.
  }
}

export function readMeterStartText(day = berlinDay()) {
  try {
    return localStorage.getItem(`driver-meter-start:${day}`) ?? ""
  } catch {
    return ""
  }
}

export function writeMeterStartText(day: string, value: string) {
  try {
    localStorage.setItem(`driver-meter-start:${day}`, value)
  } catch {
    // The end screen can ask for the number again.
  }
}

export function driverDayStarted(day = berlinDay()) {
  try {
    return localStorage.getItem(STARTED_KEY) === day
  } catch {
    return false
  }
}

export function RememberDriverStart({ day }: { day: string }) {
  useEffect(() => {
    rememberDriverStart(day)
  }, [day])
  return null
}

export function DriverMorning({
  greeting,
  quote,
  onTime,
  children,
}: {
  greeting: string
  quote: string
  onTime: boolean
  children: React.ReactNode
}) {
  const { t } = useDriverPhrase()
  const router = useRouter()
  const [phase, setPhase] = useState<"check" | "open" | "closed">("check")
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")
  const [reading, setReading] = useState("")
  const [photoUrl, setPhotoUrl] = useState<string | null>(null)
  const photoBlob = useRef<Blob | null>(null)
  const photoInput = useRef<HTMLInputElement>(null)
  const meter = measureFromText(reading, METER_MAX)

  useEffect(() => {
    setPhase(driverDayStarted() ? "closed" : "open")
  }, [])

  async function start() {
    if (pending) return
    setPending(true)
    setError("")
    const result = await beginDriverDay()
    setPending(false)
    if (!result.ok) {
      setError(result.error || t("morningFailed"))
      return
    }
    const day = berlinDay()
    writeMeterStartText(day, reading)
    const blob = photoBlob.current
    if (blob) {
      void rememberFuelShot(`start:${day}`, blob).catch(() => {})
      const body = new FormData()
      body.set("day", day)
      body.set("which", "start")
      body.set("photo", new File([blob], "start.jpg", { type: blob.type || "image/jpeg" }))
      void saveMeterPhoto(body).catch(() => {})
    }
    rememberDriverStart()
    setPhase("closed")
    router.refresh()
  }

  async function onPhoto(file: File) {
    const blob = await compressPhoto(file)
    photoBlob.current = blob
    setPhotoUrl((current) => {
      if (current) URL.revokeObjectURL(current)
      return URL.createObjectURL(blob)
    })
  }

  if (phase === "closed") return children
  if (phase === "check") {
    return (
      <>
        <div className="invisible" aria-hidden="true">
          {children}
        </div>
        <div className="fixed inset-0 z-[80] bg-black" />
      </>
    )
  }

  return (
    <>
      <div className="invisible" aria-hidden="true">
        {children}
      </div>
      <div className="fixed inset-0 z-[80] flex flex-col bg-black px-6 py-10 text-white">
        <p className="text-sm text-zinc-500">Delivery Manager</p>
        <div className="flex flex-1 flex-col justify-center gap-6">
          <h1 className="text-4xl font-semibold leading-tight">{greeting}</h1>
          <p className="text-xl leading-snug text-zinc-200">{quote}</p>
          <p className="text-sm text-zinc-400">{t("morningDeadline")}</p>
          <p className="text-sm text-zinc-400">{onTime ? t("morningPoint") : t("morningLate")}</p>
          {error ? <p className="text-sm text-red-300">{error}</p> : null}
          <div className="flex flex-col gap-3">
            <p className="text-base font-medium">{t("meterStartLabel")}</p>
            <p className="text-sm text-zinc-400">{t("meterStartHint")}</p>
            {photoUrl ? <img src={photoUrl} alt="" className="max-h-36 w-full rounded-xl object-cover" /> : null}
            <input
              ref={photoInput}
              type="file"
              accept="image/*"
              capture="environment"
              className="sr-only"
              tabIndex={-1}
              onChange={(event) => {
                const file = event.target.files?.[0]
                event.target.value = ""
                if (file) void onPhoto(file)
              }}
            />
            <button
              type="button"
              className="h-12 rounded-full border border-white/40 text-base"
              onClick={() => photoInput.current?.click()}
            >
              {t("meterPhoto")}
            </button>
            <label className="flex flex-col gap-1 text-sm text-zinc-300">
              {t("meterReading")}
              <input
                inputMode="decimal"
                autoComplete="off"
                value={reading}
                onChange={(event) => setReading(event.target.value)}
                className="h-12 rounded-xl bg-white px-3 text-base text-black tabular-nums"
              />
            </label>
          </div>
        </div>
        <button
          type="button"
          className="h-14 rounded-full bg-white text-base font-medium text-black disabled:opacity-60"
          disabled={pending || meter == null || !photoUrl}
          onClick={() => void start()}
        >
          {t("morningStart")}
        </button>
      </div>
    </>
  )
}

async function compressPhoto(file: File) {
  try {
    const bitmap = await createImageBitmap(file)
    const longest = Math.max(bitmap.width, bitmap.height)
    const scale = Math.min(1, 1600 / longest)
    const canvas = document.createElement("canvas")
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const context = canvas.getContext("2d")
    if (!context) return file
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.72))
    bitmap.close()
    return blob ?? file
  } catch {
    return file
  }
}