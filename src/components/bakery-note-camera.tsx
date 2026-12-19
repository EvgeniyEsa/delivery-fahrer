"use client"

import { Camera } from "lucide-react"
import { useEffect, useRef, useState, type ReactNode } from "react"

import { saveBakeryNote, saveStopDelivered } from "@/app/driver/actions"
import { enqueueNoteUpload, sendStagedNote } from "@/lib/bakery-note-send"
import { useBakeryPhotographed, useBakeryPickupReady, useOpenUnpackedStop } from "@/components/collected-goods"
import { paintLocalDelivery } from "@/components/confirm-stop-button"
import { useDriverPhrase } from "@/components/driver-prefs"
import { formatDriverTime } from "@/lib/delivery-date"
import { buttonVariants } from "@/components/ui/button"
import type { BakeryNote } from "@/lib/bakery-notes"
import type { DriverBakery } from "@/lib/product-photos"
import {
  forgetDelivery,
  forgetPhoto,
  holdScreen,
  listLocalPhotos,
  readDeliveries,
  rememberDelivery,
  rememberPhoto,
  stagePhoto,
} from "@/lib/tour-device"
import { cn } from "cn"

type ShownNote = BakeryNote & { localId?: string }

export function BakeryNoteCamera({
  day,
  bakery,
  notes,
  invoice,
  map,
  pickup,
}: {
  day: string
  bakery: DriverBakery
  notes: BakeryNote[]
  invoice: ReactNode
  map: ReactNode
  pickup: { stopId: string; shopify: boolean } | null
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [remind, setRemind] = useState(false)
  const [extra, setExtra] = useState<ShownNote[]>([])
  const [error, setError] = useState("")
  const [pending, setPending] = useState(false)
  const [localAt, setLocalAt] = useState<string | null>(null)
  const { t, locale } = useDriverPhrase()
  const photos: ShownNote[] = [...notes, ...extra]
  const pickupReady = useBakeryPickupReady(bakery)
  const openUnpacked = useOpenUnpackedStop(bakery)
  const onPhotographed = useBakeryPhotographed()
  const canFinish = pickup != null && pickupReady.ready && pickupReady.left === 0

  useEffect(() => {
    if (!remind) return
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setRemind(false)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [remind])

  useEffect(() => {
    if (!pickup) return
    setLocalAt(readDeliveries(day)[pickup.stopId]?.at ?? null)
  }, [day, pickup])

  useEffect(() => {
    function onOpen(event: Event) {
      const name = (event as CustomEvent<string>).detail
      if (name !== bakery || !pickup || localAt) return
      setRemind(true)
    }
    window.addEventListener("open-bakery-photo", onOpen)
    return () => window.removeEventListener("open-bakery-photo", onOpen)
  }, [bakery, pickup, localAt])

  useEffect(() => {
    let cancel = false
    const urls: string[] = []
    listLocalPhotos(day)
      .then((rows) => {
        if (cancel) return
        const added = rows.flatMap((row) => {
          if (row.bakery !== bakery) return []
          const src = URL.createObjectURL(row.blob)
          urls.push(src)
          return [{ bakery, day, takenAt: row.createdAt, label: "", src, localId: row.id }]
        })
        if (added.length === 0) return
        setExtra((current) => {
          const known = new Set(current.map((note) => note.localId))
          return [...current, ...added.filter((note) => !known.has(note.localId))]
        })
      })
      .catch(() => {})
    return () => {
      cancel = true
      for (const url of urls) URL.revokeObjectURL(url)
    }
  }, [bakery, day])

  function finishPhoto() {
    setRemind(false)
    if (pickup && !readDeliveries(day)[pickup.stopId]) {
      const at = new Date().toISOString()
      rememberDelivery(day, pickup.stopId, { at, shopify: pickup.shopify })
      setLocalAt(at)
      const details = document.querySelector(`details[data-pickup="${CSS.escape(bakery)}"]`)
      if (details instanceof HTMLDetailsElement) {
        paintLocalDelivery(details, at)
        details.open = false
      }
      window.dispatchEvent(new Event("tour-queue"))
      if (navigator.onLine) {
        void saveStopDelivered(pickup.stopId, pickup.shopify, day, at)
          .then((result) => {
            if (result.ok) forgetDelivery(day, pickup.stopId)
          })
          .catch(() => holdScreen())
          .finally(() => window.dispatchEvent(new Event("tour-queue")))
      }
    }
    onPhotographed?.(bakery)
  }

  async function onFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    const id = crypto.randomUUID()
    const createdAt = new Date().toISOString()
    const original = file.slice(0, file.size, file.type || "image/jpeg")
    stagePhoto({ id, day, bakery, createdAt, blob: original })
    event.target.value = ""
    setError("")
    setPending(true)
    const src = URL.createObjectURL(original)
    setExtra((current) => [...current, { bakery, day, takenAt: createdAt, label: "", src, localId: id }])
    void rememberPhoto({ id, day, bakery, createdAt, blob: original }).catch(() => {})
    try {
      const uploaded = await sendStagedNote(
        id,
        async () => {
          if (!navigator.onLine) return false
          const blob = await compressPhoto(file).catch(() => original)
          return enqueueNoteUpload(async () => {
            const body = new FormData()
            body.set("day", day)
            body.set("bakery", bakery)
            body.set("photo", new File([blob], "note.jpg", { type: "image/jpeg" }))
            const result = await saveBakeryNote(body)
            if (!result.ok) return false
            setExtra((current) => current.map((note) => (note.localId === id ? result.note : note)))
            return true
          })
        },
        () => forgetPhoto(id),
      )
      if (!uploaded) holdScreen()
      setRemind(true)
    } catch {
      holdScreen()
      setRemind(true)
    } finally {
      setPending(false)
      window.dispatchEvent(new Event("tour-queue"))
    }
  }

  return (
    <>
      <div className="mt-3">
        <p className="text-sm font-semibold">{t("deliveryNote")}</p>
        {invoice}
        {photos.length > 0 ? (
          <div className="mt-2 flex items-start gap-2 overflow-x-auto">
            {photos.map((note) => (
              <a
                key={note.localId ?? note.src}
                href={note.src}
                target="_blank"
                rel="noopener noreferrer"
                className="block w-24 shrink-0"
              >
                <img
                  src={note.src}
                  alt={`${t("deliveryNote")} ${formatDriverTime(note.takenAt, locale)}`}
                  className="h-24 w-24 rounded-md object-cover ring-1 ring-black/10"
                />
                <span className="mt-1 block text-xs leading-tight">{formatDriverTime(note.takenAt, locale)}</span>
              </a>
            ))}
            {bakery === "Kockartz" ? (
              <button
                type="button"
                className={cn(buttonVariants({ size: "lg", variant: "outline" }), "h-24 shrink-0 px-3 text-sm")}
                disabled={pending}
                onClick={() => inputRef.current?.click()}
              >
                {t("anotherPhoto")}
              </button>
            ) : null}
          </div>
        ) : null}
        {error ? <p className="mt-2 text-sm text-red-700">{error}</p> : null}
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={onFile}
      />
      <div className="mt-3 flex flex-col gap-2">
        {photos.length > 0 && (localAt || notes.length > 0) ? map : null}
        {localAt ? (
          <p className="text-sm">{t("savedPhone", { time: formatDriverTime(localAt, locale) })}</p>
        ) : pickup && !canFinish ? (
          <button
            type="button"
            className="text-left text-sm underline"
            onClick={openUnpacked}
          >
            {t("markFirst", { left: pickupReady.left })}
          </button>
        ) : null}
        <div className={cn("flex items-stretch gap-2", !pickup && "justify-end")}>
          {pickup && !localAt ? (
            <button
              type="button"
              className={cn(buttonVariants({ size: "lg" }), "h-12 min-w-0 flex-1 text-base")}
              disabled={!canFinish}
              data-all-picked=""
              onClick={() => setRemind(true)}
            >
              {t("allPicked")}
            </button>
          ) : null}
          <button
            type="button"
            aria-label={t("photoNote")}
            className={cn(buttonVariants({ size: "lg", variant: "outline" }), "h-12 w-12 shrink-0 px-0")}
            data-photo-note=""
            disabled={pending}
            onClick={() => inputRef.current?.click()}
          >
            <Camera className={cn("size-5", pending && "animate-pulse")} />
          </button>
        </div>
      </div>
      {remind ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4 sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-labelledby="bakery-note-reminder"
          onClick={() => setRemind(false)}
        >
          <div
            className="w-full max-w-sm rounded-xl bg-background p-4 text-foreground shadow-lg"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 id="bakery-note-reminder" className="text-xl font-semibold">
              {t("photoNote")}
            </h2>
            <p className="mt-2 text-base">
              {t("photoHint", { bakery })}
            </p>
            {photos.length > 0 ? <p className="mt-2 text-sm text-muted-foreground">{t("photoSaved")}</p> : null}
            <div className="mt-4 flex flex-col gap-2">
              <button
                type="button"
                className={cn(buttonVariants({ size: "lg" }), "h-12 w-full text-base")}
                disabled={pending}
                onClick={() => inputRef.current?.click()}
              >
                <Camera className={cn("size-5", pending && "animate-pulse")} />
                {t("photograph")}
              </button>
              {pickup ? (
                <button
                  type="button"
                  className={cn(buttonVariants({ size: "lg", variant: "outline" }), "h-12 w-full text-base")}
                  disabled={photos.length === 0}
                  onClick={() => {
                    if (photos.length === 0) return
                    finishPhoto()
                  }}
                >
                  {t("done")}
                </button>
              ) : null}
              <button
                type="button"
                className="h-12 w-full text-base text-muted-foreground"
                onClick={() => setRemind(false)}
              >
                {t("back")}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  )
}

async function compressPhoto(file: File) {
  const bitmap = await createImageBitmap(file)
  const longest = Math.max(bitmap.width, bitmap.height)
  const scale = Math.min(1, 1600 / longest)
  const canvas = document.createElement("canvas")
  canvas.width = Math.max(1, Math.round(bitmap.width * scale))
  canvas.height = Math.max(1, Math.round(bitmap.height * scale))
  const context = canvas.getContext("2d")
  if (!context) return file
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", 0.72),
  )
  bitmap.close()
  return blob ?? file
}
