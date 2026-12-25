"use client"

import { useEffect, useState } from "react"
import { createPortal } from "react-dom"

import { auszugDisplayDate, parseAuszug } from "@/lib/finance-auszug"
import { previewKind, previewMedia, type PreviewKind } from "@/lib/finance-preview"
import { formatPrice } from "@/lib/product-types"

export function FinancePreview({
  href,
  name,
  label,
  size = "small",
  trigger = "thumb",
}: {
  href: string
  name: string
  label: string
  size?: "small" | "large"
  trigger?: "thumb" | "check"
}) {
  const kind = previewKind(name)
  const media = previewMedia(kind)
  const [open, setOpen] = useState(false)
  const [status, setStatus] = useState("")
  const large = size === "large"
  return (
    <>
      {trigger === "check" ? (
        <button
          type="button"
          data-finance-preview=""
          data-auszug-check-preview=""
          data-preview-kind={media}
          className="font-semibold text-green-700"
          aria-label={label}
          onClick={() => setOpen(true)}
        >
          ✓
        </button>
      ) : (
      <div className={large ? "flex w-full max-w-full flex-col" : "flex w-20 flex-col"}>
        <button
          type="button"
          data-finance-preview=""
          data-preview-kind={media}
          className={large ? "relative block h-52 w-full max-w-full overflow-hidden rounded-md bg-white ring-1 ring-foreground/15" : "relative block h-28 w-20 overflow-hidden rounded-md bg-white ring-1 ring-foreground/15"}
          aria-label={label}
          onClick={() => setOpen(true)}
        >
          <Thumb href={href} kind={kind} large={large} onStatus={setStatus} />
        </button>
        <p data-preview-status="" className={large ? "min-h-4 break-words text-center text-xs leading-4 text-muted-foreground" : "min-h-4 break-words text-center text-[10px] leading-4 text-muted-foreground"}>
          {status || name}
        </p>
      </div>
      )}
      {open
        ? createPortal(
            <div className="fixed inset-0 z-[80] flex flex-col bg-black/80 p-3" data-finance-viewer="">
              <div className="mb-3 flex justify-end gap-2">
                <a href={href} target="_blank" rel="noreferrer" className="rounded-md bg-white px-3 py-2 text-sm">
                  Открыть
                </a>
                <button type="button" className="rounded-md bg-white px-3 py-2 text-sm" onClick={() => setOpen(false)}>
                  Закрыть
                </button>
              </div>
              <div className="min-h-0 flex-1 overflow-auto rounded-md bg-white">
                <Thumb href={href} kind={kind} full />
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  )
}

function Thumb({
  href,
  kind,
  full = false,
  large = false,
  onStatus,
}: {
  href: string
  kind: PreviewKind
  full?: boolean
  large?: boolean
  onStatus?: (status: string) => void
}) {
  if (kind === "jpeg" || kind === "png") {
    return <img src={href} alt="" className={full ? "mx-auto max-h-full max-w-full object-contain" : large ? "h-52 w-full max-w-full object-contain" : "h-28 w-20 object-contain"} />
  }
  if (kind === "pdf") {
    if (full) {
      return <iframe title="PDF" src={`${href}#view=Fit`} className="h-full min-h-[calc(100vh-5rem)] w-full" />
    }
    if (href.startsWith("blob:")) {
      return <iframe title="PDF" src={`${href}#view=Fit`} className={large ? "h-52 w-full" : "h-28 w-20"} />
    }
    const previewHref = href.includes("preview=1") ? href : `${href}${href.includes("?") ? "&" : "?"}preview=1`
    return (
      <img
        data-pdf-page=""
        src={previewHref}
        alt=""
        className={large ? "h-52 w-full max-w-full object-contain object-top" : "h-28 w-20 object-contain object-top"}
        onError={() => onStatus?.("PDF не открылся")}
      />
    )
  }
  return <TextThumb href={href} full={full} large={large} onStatus={onStatus} />
}

function TextThumb({
  href,
  full,
  large,
  onStatus,
}: {
  href: string
  full: boolean
  large: boolean
  onStatus?: (status: string) => void
}) {
  const [text, setText] = useState("")
  useEffect(() => {
    let live = true
    fetch(href)
      .then(async (response) => {
        if (!response.ok) throw new Error("missing")
        return response.text()
      })
      .then((body) => {
        if (live) setText(body)
      })
      .catch(() => {
        if (live) onStatus?.("Файл не открылся")
      })
    return () => {
      live = false
    }
  }, [href, onStatus])
  const lines = parseAuszug(text)
  if (lines.length > 0) {
    const shown = full ? lines : lines.slice(0, 8)
    return (
      <div
        data-text-preview=""
        className={
          full
            ? "p-4 text-sm"
            : large
              ? "h-52 w-full max-w-full overflow-hidden p-1 text-left text-[8px] leading-tight"
              : "h-28 w-20 overflow-hidden p-1 text-left text-[7px] leading-tight"
        }
      >
        {shown.map((line) => (
          <p key={line.id} className="truncate">
            {auszugDisplayDate(line.date)} {line.counterparty || "—"} {formatPrice(line.signed)}
          </p>
        ))}
      </div>
    )
  }
  const shown = full ? text : text.split(/\r?\n/).filter(Boolean).slice(0, 12).join("\n")
  return (
    <pre
      data-text-preview=""
      className={
        full
          ? "whitespace-pre-wrap p-4 text-sm"
          : large
            ? "h-52 w-full max-w-full overflow-hidden whitespace-pre-wrap p-1 text-left text-[7px] leading-tight"
            : "h-28 w-20 overflow-hidden whitespace-pre-wrap p-1 text-left text-[6px] leading-tight"
      }
    >
      {shown}
    </pre>
  )
}
