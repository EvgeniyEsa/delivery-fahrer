"use client"

import { useRouter } from "next/navigation"
import { useEffect } from "react"

import { AMAZON_ORDERS_REFRESH_MS } from "@/lib/amazon-sp-order-view"

export function AmazonOrdersRefresh() {
  const router = useRouter()
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") router.refresh()
    }
    const timer = window.setInterval(refresh, AMAZON_ORDERS_REFRESH_MS)
    document.addEventListener("visibilitychange", refresh)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener("visibilitychange", refresh)
    }
  }, [router])
  return null
}
