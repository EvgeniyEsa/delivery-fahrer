"use client"

import { useRef, useState } from "react"

import { savePostalTicket } from "@/app/driver/actions"
import { useDriverPhrase } from "@/components/driver-prefs"

export function PostalTicketButton({
  day,
  orderId,
  savedSrc,
}: {
  day: string
  orderId: string
  savedSrc: string | null
}) {
  const { t } = useDriverPhrase()
  const input = useRef<HTMLInputElement>(null)
  const [src, setSrc] = useState(savedSrc)
  const [error, setError] = useState("")
  const [pending, setPending] = useState(false)

  async function onPick(file: File | undefined) {
    if (!file) return
    setPending(true)
    setError("")
    const preview = URL.createObjectURL(file)
    const body = new FormData()
    body.set("day", day)
    body.set("order", orderId)
    body.set("photo", file)
    try {
      const result = await savePostalTicket(body)
      if (!result.ok) {
        setError(t("photoFailed"))
        URL.revokeObjectURL(preview)
        return
      }
      setSrc(result.src)
      URL.revokeObjectURL(preview)
    } catch {
      setSrc(preview)
      setError(t("offline"))
    } finally {
      setPending(false)
      if (input.current) input.current.value = ""
    }
  }

  return (
    <div className="mt-2 flex flex-col gap-2">
      {src ? (
        // The driver just took this receipt; the address is same-origin or a local preview.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" className="max-h-40 w-full rounded-md object-contain bg-white" />
      ) : null}
      <input
        ref={input}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        onChange={(event) => void onPick(event.target.files?.[0])}
      />
      <button
        type="button"
        disabled={pending}
        onClick={() => input.current?.click()}
        className="rounded-md bg-neutral-950 px-3 py-2 text-sm font-semibold text-white disabled:opacity-60"
      >
        {pending ? t("photograph") : t("photoTicket")}
      </button>
      {error ? <p className="text-xs font-medium">{error}</p> : null}
    </div>
  )
}
