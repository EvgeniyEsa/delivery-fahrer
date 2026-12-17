"use client"

import { useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"

import { savePrintenPhoto } from "@/app/printen/actions"

export function PrintenItemPhoto({
  party,
  item,
  updatedAt,
  canUpload,
}: {
  party: string
  item: string
  updatedAt: string
  canUpload: boolean
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [stamp, setStamp] = useState(updatedAt)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")
  const [open, setOpen] = useState(false)
  const src = stamp
    ? `/printen-photo?party=${encodeURIComponent(party)}&item=${encodeURIComponent(item)}&v=${encodeURIComponent(stamp)}`
    : ""

  async function onFile(file: File | undefined) {
    if (!file) return
    setError("")
    setPending(true)
    try {
      const prepared = await shrinkPhoto(file)
      const formData = new FormData()
      formData.set("party", party)
      formData.set("item", item)
      formData.set("photo", prepared)
      const result = await savePrintenPhoto(formData)
      if (!result.ok) {
        setError(result.error)
        return
      }
      setStamp(result.updatedAt)
    } catch {
      setError("Das Foto konnte nicht gespeichert werden.")
    } finally {
      setPending(false)
      if (inputRef.current) inputRef.current.value = ""
    }
  }

  if (!src && !canUpload) return null

  return (
    <div className="flex shrink-0 items-center gap-2">
      {src ? (
        <button type="button" className="shrink-0" aria-label={`${item} vergrößern`} onClick={() => setOpen(true)}>
          <img src={src} alt="" className="size-12 rounded-md object-cover" />
        </button>
      ) : null}
      {open && src ? (
        <PhotoPreview
          src={src}
          label={item}
          onClose={() => setOpen(false)}
          onReplace={canUpload ? () => inputRef.current?.click() : undefined}
          replacing={pending}
          error={error}
        />
      ) : null}
      {canUpload && !src ? (
        <button
          type="button"
          className="h-8 rounded-lg bg-white px-2 text-sm ring-1 ring-foreground/15 disabled:opacity-50 dark:bg-zinc-950"
          disabled={pending}
          onClick={() => inputRef.current?.click()}
        >
          {pending ? "…" : "Foto"}
        </button>
      ) : null}
      {canUpload ? (
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
          className="hidden"
          onChange={(event) => void onFile(event.target.files?.[0])}
        />
      ) : null}
      {error ? <span className="max-w-36 text-xs text-destructive">{error}</span> : null}
    </div>
  )
}

export function PhotoPreview({
  src,
  label,
  onClose,
  onReplace,
  replacing = false,
  error = "",
}: {
  src: string
  label: string
  onClose: () => void
  onReplace?: () => void
  replacing?: boolean
  error?: string
}) {
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose()
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [onClose])

  if (typeof document === "undefined") return null

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={label}
      onClick={onClose}
    >
      <div className="flex max-h-full max-w-full flex-col items-center gap-3" onClick={(event) => event.stopPropagation()}>
        <img src={src} alt={label} className="min-h-0 max-h-[calc(100vh-8rem)] max-w-[90vw] rounded-lg object-contain" />
        {onReplace ? (
          <button
            type="button"
            className="h-11 shrink-0 rounded-lg bg-white px-4 text-base font-medium text-black disabled:opacity-50"
            disabled={replacing}
            onClick={onReplace}
          >
            {replacing ? "…" : "Ändern"}
          </button>
        ) : null}
        {error ? <p className="max-w-sm text-center text-sm text-white">{error}</p> : null}
      </div>
    </div>,
    document.body,
  )
}

async function shrinkPhoto(file: File) {
  try {
    const bitmap = await createImageBitmap(file)
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height))
    const width = Math.max(1, Math.round(bitmap.width * scale))
    const height = Math.max(1, Math.round(bitmap.height * scale))
    const canvas = document.createElement("canvas")
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext("2d")
    if (!context) {
      bitmap.close()
      return file
    }
    context.drawImage(bitmap, 0, 0, width, height)
    bitmap.close()
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.82))
    if (!blob) return file
    return new File([blob], "printen.jpg", { type: "image/jpeg" })
  } catch {
    return file
  }
}
