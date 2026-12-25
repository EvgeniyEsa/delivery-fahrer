"use client"

import Link from "next/link"
import { ArrowRight } from "lucide-react"

import { PORTAL_TOUR_START } from "@/lib/portal-tour"

const buttonClass = "inline-flex min-h-11 items-center gap-2 text-left underline underline-offset-4"

function TourLabel() {
  return (
    <>
      <ArrowRight aria-hidden className="size-4 shrink-0" />
      <span>Tour zeigen</span>
    </>
  )
}

export function PortalTourButton({ href }: { href?: string }) {
  if (href) {
    return (
      <Link href={href} title="Tour zeigen" aria-label="Tour zeigen" className={buttonClass}>
        <TourLabel />
      </Link>
    )
  }
  return (
    <button
      type="button"
      title="Tour zeigen"
      aria-label="Tour zeigen"
      className={buttonClass}
      onClick={() => window.dispatchEvent(new Event(PORTAL_TOUR_START))}
    >
      <TourLabel />
    </button>
  )
}
