"use client"

import { useEffect } from "react"

import { holdDriverFavicon } from "@/lib/driver-favicon-spin"

export function DriverFaviconSpin() {
  useEffect(() => holdDriverFavicon(), [])
  return null
}
