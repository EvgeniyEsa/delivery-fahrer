"use client"

import { useEffect, useRef } from "react"

import { lockFinanceReport } from "@/app/(dashboard)/finance/actions"
import { FINANCE_IDLE_MS, financeIdleDue } from "@/lib/finance-idle"

const ACTIVITY = ["mousemove", "mousedown", "keydown", "touchstart", "wheel"] as const

export function FinanceIdleLock() {
  const last = useRef(0)
  const locking = useRef(false)

  useEffect(() => {
    last.current = Date.now()
    const mark = () => {
      last.current = Date.now()
    }
    for (const name of ACTIVITY) window.addEventListener(name, mark, { passive: true })
    const timer = window.setInterval(() => {
      if (locking.current || !financeIdleDue(last.current, Date.now(), FINANCE_IDLE_MS)) return
      locking.current = true
      void lockFinanceReport().then(() => {
        window.location.assign("/finance")
      })
    }, 1000)
    return () => {
      window.clearInterval(timer)
      for (const name of ACTIVITY) window.removeEventListener(name, mark)
    }
  }, [])

  return null
}
