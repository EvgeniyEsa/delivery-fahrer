"use client"

import { useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"

import { saveDeliveryProof } from "@/app/driver/actions"
import { useCollectedOnRoad } from "@/components/collected-goods"
import { useDriverPhrase } from "@/components/driver-prefs"
import { buttonVariants } from "@/components/ui/button"
import { deliveryProofClientKey, deliveryProofPressAction, deliveryProofShown } from "@/lib/delivery-proof-key"
import { cn } from "cn"

export function DeliveryProofCamera({
  day,
  stopId,
  savedSrc = "",
}: {
  day: string
  stopId: string
  savedSrc?: string
}) {
  const onRoad = useCollectedOnRoad()
  const inputRef = useRef<HTMLInputElement>(null)
  const { t } = useDriverPhrase()
  const clientKey = deliveryProofClientKey(stopId)
  const [src, setSrc] = useState(savedSrc)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")
  const [viewing, setViewing] = useState(false)

  useEffect(() => {
    if (savedSrc) {
      setSrc(savedSrc)
      return
    }
    if (!clientKey) return
    const local = readLocalProof(clientKey)
    if (local) setSrc(local)
  }, [clientKey, savedSrc])

  useEffect(() => {
    if (!viewing) return
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setViewing(false)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [viewing])

  if (!clientKey || !deliveryProofShown({ onRoad, hasPhoto: Boolean(src) })) return null

  function openCamera() {
    inputRef.current?.click()
  }

  function onPress() {
    if (deliveryProofPressAction(Boolean(src)) === "view") {
      setViewing(true)
      return
    }
    openCamera()
  }

  async function onFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ""
    if (!file || !clientKey) return
    setError("")
    setPending(true)
    setViewing(false)
    try {
      const blob = await compressPhoto(file).catch(() => file)
      const local = await blobToDataUrl(blob)
      writeLocalProof(clientKey, local)
      setSrc(local)
      if (!navigator.onLine) return
      const body = new FormData()
      body.set("day", day)
      body.set("stopId", stopId)
      body.set("photo", new File([blob], "proof.jpg", { type: "image/jpeg" }))
      const result = await saveDeliveryProof(body)
      if (!result.ok) {
        setError(t("photoFailed"))
        return
      }
      setSrc(result.src)
    } catch {
      setError(t("photoFailed"))
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="mt-3">
      <button
        type="button"
        data-delivery-proof=""
        disabled={pending}
        className={cn(buttonVariants({ size: "lg", variant: src ? "outline" : "default" }), "h-11 w-full overflow-hidden px-3 text-base font-semibold")}
        style={{ height: 44, minHeight: 44 }}
        onClick={onPress}
      >
        {src ? (
          <img
            data-delivery-proof-photo=""
            src={src}
            alt=""
            className="h-8 w-8 rounded object-cover"
          />
        ) : (
          t("photoPlace")
        )}
      </button>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={onFile}
      />
      {error ? <p className="mt-1 text-sm text-red-700">{error}</p> : null}
      {viewing && src && typeof document !== "undefined"
        ? createPortal(
            <div
              className="fixed inset-0 z-[80] flex flex-col bg-black/80 p-3"
              role="dialog"
              aria-modal="true"
              aria-label={t("photoPlace")}
              data-delivery-proof-viewer=""
              onClick={(event) => event.stopPropagation()}
              onPointerDown={(event) => event.stopPropagation()}
            >
              <div className="mb-3 flex justify-end gap-2">
                {onRoad ? (
                  <button
                    type="button"
                    className="rounded-md bg-white px-3 py-2 text-sm text-zinc-900"
                    onClick={openCamera}
                  >
                    {t("photoRetake")}
                  </button>
                ) : null}
                <button
                  type="button"
                  className="rounded-md bg-white px-3 py-2 text-sm text-zinc-900"
                  onClick={() => setViewing(false)}
                >
                  {t("cancel")}
                </button>
              </div>
              <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto">
                <img src={src} alt={t("photoPlace")} className="max-h-full max-w-full object-contain" />
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  )
}

function localKey(clientKey: string) {
  return `delivery-proofs:${clientKey}`
}

function readLocalProof(clientKey: string) {
  try {
    return localStorage.getItem(localKey(clientKey)) ?? ""
  } catch {
    return ""
  }
}

function writeLocalProof(clientKey: string, src: string) {
  try {
    localStorage.setItem(localKey(clientKey), src)
  } catch {
    // The picture stays on screen until the upload finishes.
  }
}

function blobToDataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ""))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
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
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.72))
  bitmap.close()
  return blob ?? file
}
