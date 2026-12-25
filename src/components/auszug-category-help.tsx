"use client"

import { useState } from "react"
import { createPortal } from "react-dom"

import { AUSZUG_CATEGORY_HELP } from "@/lib/auszug-category-help"

export function AuszugCategoryHelp() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        data-auszug-category-info=""
        aria-label="Kategorien erklären"
        title="Kategorien"
        className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-semibold text-foreground"
        onClick={() => setOpen(true)}
      >
        i
      </button>
      {open
        ? createPortal(
            <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-label="Kategorien">
              <div className="max-h-[80vh] w-full max-w-md overflow-auto rounded-xl bg-card p-4 shadow-lg">
                <div className="mb-3 flex items-center justify-between gap-3">
                  <h2 className="font-medium">Kategorien</h2>
                  <button type="button" className="rounded-md border px-3 py-1 text-sm" onClick={() => setOpen(false)}>
                    Schließen
                  </button>
                </div>
                <ul className="flex flex-col gap-3 text-sm">
                  {AUSZUG_CATEGORY_HELP.map((row) => (
                    <li key={row.id || "empty"}>
                      <p className="font-medium">{row.label}</p>
                      <p className="text-muted-foreground">{row.text}</p>
                    </li>
                  ))}
                </ul>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  )
}
