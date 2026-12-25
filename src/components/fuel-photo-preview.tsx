"use client"

import { useState } from "react"

export function FuelPhotoPreview({ day }: { day: string }) {
  const [open, setOpen] = useState(false)

  return (
    <>
      <button type="button" className="underline" onClick={() => setOpen(true)}>
        Фото
      </button>
      {open ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Фото"
          onClick={() => setOpen(false)}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={`/driver-fuel?day=${day}`}
            alt="Фото"
            className="max-h-full max-w-full object-contain"
            onClick={(event) => event.stopPropagation()}
          />
        </div>
      ) : null}
    </>
  )
}
