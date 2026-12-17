"use client"

import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react"
import Link from "next/link"
import { useLinkStatus } from "next/link"

import { buttonVariants } from "@/components/ui/button"
import { cn } from "cn"

export function DriverDaySwitch({
  href,
  direction,
  label,
}: {
  href: string | null
  direction: "back" | "forward"
  label: string
}) {
  const className = cn(buttonVariants({ variant: "outline", size: "icon" }), "relative size-10 active:bg-primary active:text-primary-foreground")
  const icon = direction === "back" ? <ChevronLeft /> : <ChevronRight />
  if (!href) {
    return (
      <span className={cn(className, "opacity-40")} aria-disabled="true" aria-label={label}>
        {icon}
      </span>
    )
  }
  return (
    <Link href={href} prefetch scroll={false} className={className} aria-label={label}>
      {icon}
      <DaySwitchPending />
    </Link>
  )
}

function DaySwitchPending() {
  const { pending } = useLinkStatus()
  return (
    <span
      aria-hidden
      className={cn(
        "absolute inset-0 grid place-items-center rounded-xl bg-primary text-primary-foreground",
        pending ? "opacity-100" : "opacity-0",
      )}
    >
      <Loader2 className={cn("size-4", pending && "animate-spin")} />
    </span>
  )
}
