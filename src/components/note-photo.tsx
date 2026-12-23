"use client"

import { useEffect, useState } from "react"
import { createPortal } from "react-dom"

export function NotePhoto({
  src,
  alt,
  caption,
  closeLabel,
  imageClassName,
}: {
  src: string
  alt: string
  caption?: string
  closeLabel: string
  imageClassName: string
}) {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!open) return
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [open])

  return (
    <>
      <button
        type="button"
        data-note-photo=""
        className="block shrink-0 text-left"
        aria-label={alt}
        onClick={() => setOpen(true)}
      >
        <img src={src} alt="" className={imageClassName} />
        {caption ? <span className="mt-1 block text-xs leading-tight">{caption}</span> : null}
      </button>
      {open
        ? createPortal(
            <div
              className="fixed inset-0 z-[80] flex flex-col bg-black/80 p-3"
              role="dialog"
              aria-modal="true"
              aria-label={alt}
              data-note-photo-viewer=""
            >
              <div className="mb-3 flex justify-end">
                <button
                  type="button"
                  className="rounded-md bg-white px-3 py-2 text-sm text-zinc-900"
                  onClick={() => setOpen(false)}
                >
                  {closeLabel}
                </button>
              </div>
              <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto">
                <img src={src} alt={alt} className="max-h-full max-w-full object-contain" />
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  )
}
