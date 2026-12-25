"use client"

import { LogOut } from "lucide-react"
import { useEffect, useState } from "react"

import { logoutB2b } from "@/app/order/login/actions"

export function PortalMenuLogout() {
  const [shift, setShift] = useState(0)

  useEffect(() => {
    const place = () => {
      if (window.innerWidth < 768) {
        setShift(0)
        return
      }
      const row = document.querySelector("[data-portal-bio]")
      const button = document.querySelector("[data-portal-logout]")
      if (!(row instanceof HTMLElement) || !(button instanceof HTMLElement)) {
        setShift(0)
        return
      }
      const delta = row.getBoundingClientRect().top - button.getBoundingClientRect().top + shift
      setShift(Math.max(0, Math.round(delta)))
    }
    place()
    window.addEventListener("resize", place)
    window.addEventListener("scroll", place, true)
    const timer = window.setInterval(place, 300)
    return () => {
      window.removeEventListener("resize", place)
      window.removeEventListener("scroll", place, true)
      window.clearInterval(timer)
    }
  }, [shift])

  return (
    <form action={logoutB2b} className="md:mt-auto" style={shift > 0 ? { marginTop: shift } : undefined}>
      <button
        type="submit"
        data-portal-logout=""
        title="Abmelden"
        aria-label="Abmelden"
        className="inline-flex min-h-11 items-center gap-2 text-left underline underline-offset-4"
      >
        <LogOut aria-hidden className="size-4 shrink-0" />
        <span>Abmelden</span>
      </button>
    </form>
  )
}
