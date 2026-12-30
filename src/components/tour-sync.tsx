"use client"

import { useEffect, useState } from "react"

import { saveBakeryNote } from "@/app/driver/actions"
import { saveStopDelivered } from "@/lib/tour-delivery-send"
import { coalesceRuns } from "@/lib/tour-send"
import { enqueueNoteUpload } from "@/lib/bakery-note-send"
import { flushDriverCorrections } from "@/components/driver-line-correct"
import { flushSettledDays } from "@/lib/driver-day-device"
import { openAfterDelivery, paintLocalDelivery } from "@/components/confirm-stop-button"
import { useDriverPhrase } from "@/components/driver-prefs"
import {
  forgetDelivery,
  berlinDay,
  forgetPastTourDays,
  forgetPhoto,
  holdScreen,
  listLocalPhotos,
  readDeliveries,
  releaseScreen,
  type LocalPhoto,
} from "@/lib/tour-device"

export function TourSync({ day }: { day: string }) {
  const { t } = useDriverPhrase()
  const [offline, setOffline] = useState(false)
  const [waiting, setWaiting] = useState(0)

  useEffect(() => {
    let cancel = false
    const deliveries = readDeliveries(day)
    for (const [stopId, row] of Object.entries(deliveries)) {
      const card = document.querySelector(`details[data-stop-id="${CSS.escape(stopId)}"]`)
      if (card instanceof HTMLDetailsElement) paintLocalDelivery(card, row.at)
    }
    const open = document.querySelector("details[data-local-delivered='true'][open]")
    if (open instanceof HTMLDetailsElement) {
      openAfterDelivery(open)
    }

    async function flushOnce() {
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        if (cancel) return
        holdScreen()
        let photoCount = 0
        try {
          photoCount = (await listLocalPhotos(day)).length
        } catch {
          photoCount = 0
        }
        setOffline(true)
        setWaiting(Object.keys(readDeliveries(day)).length + photoCount)
        return
      }
      let failed = false
      const queued = readDeliveries(day)
      for (const [stopId, row] of Object.entries(queued)) {
        try {
          const result = await saveStopDelivered(stopId, row.shopify, day, row.at, row.reason ?? "")
          if (result.ok) forgetDelivery(day, stopId)
        } catch {
          failed = true
        }
      }
      let photos: LocalPhoto[] = []
      try {
        photos = await listLocalPhotos(day)
      } catch {
        photos = []
      }
      for (const photo of photos) {
        try {
          const body = new FormData()
          body.set("day", photo.day)
          body.set("bakery", photo.bakery)
          body.set("photo", new File([photo.blob], "note.jpg", { type: "image/jpeg" }))
          const result = await enqueueNoteUpload(async () => {
            const still = await listLocalPhotos(day).catch(() => [photo])
            if (!still.some((row) => row.id === photo.id)) return { ok: true as const }
            return saveBakeryNote(body)
          })
          if (result.ok) await forgetPhoto(photo.id)
          else failed = true
        } catch {
          failed = true
        }
      }
      let correctionsLeft = 0
      try {
        correctionsLeft = await flushDriverCorrections(day)
      } catch {
        correctionsLeft = 0
      }
      let settledLeft = 0
      try {
        settledLeft = await flushSettledDays()
      } catch {
        settledLeft = 0
      }
      if (cancel) return
      const left = Object.keys(readDeliveries(day)).length
      let photoCount = 0
      try {
        photoCount = (await listLocalPhotos(day)).length
      } catch {
        photoCount = photos.length
      }
      setWaiting(left + photoCount + correctionsLeft + settledLeft)
      if (failed) holdScreen()
      else if (navigator.onLine) releaseScreen()
      if (navigator.onLine && left + photoCount + correctionsLeft + settledLeft === 0) {
        forgetPastTourDays(berlinDay())
      }
    }

    const flush = coalesceRuns(flushOnce)

    function online() {
      setOffline(false)
      void flush()
    }
    function offline() {
      setOffline(true)
    }

    function queued() {
      void flush()
    }

    setOffline(typeof navigator !== "undefined" && !navigator.onLine)
    void flush()
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/driver-sw.js", { scope: "/driver" }).catch(() => {})
    }
    window.addEventListener("online", online)
    window.addEventListener("offline", offline)
    window.addEventListener("tour-queue", queued)
    return () => {
      cancel = true
      window.removeEventListener("online", online)
      window.removeEventListener("offline", offline)
      window.removeEventListener("tour-queue", queued)
    }
  }, [day])

  if (!offline && waiting === 0) return null
  return (
    <p className="rounded-xl bg-amber-100 px-4 py-3 text-sm text-amber-950">
      {offline ? `${t("offline")} ` : ""}
      {t("tourKept")}
    </p>
  )
}
