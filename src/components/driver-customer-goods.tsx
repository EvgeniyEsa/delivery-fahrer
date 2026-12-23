"use client"

import { useEffect, type ReactNode } from "react"

import { useCollectedOnRoad } from "@/components/collected-goods"
import { DriverStopGoods } from "@/components/driver-stop-goods"
import { collectWarenHidden } from "@/lib/driver-collect-start"

export function DriverCustomerGoods({
  children,
  after,
}: {
  children: ReactNode
  after?: ReactNode
}) {
  const onRoad = useCollectedOnRoad()
  const collecting = !onRoad
  return (
    <DriverStopGoods startOpen={collecting} hideToggle={collectWarenHidden({ collecting })} after={after}>
      {children}
    </DriverStopGoods>
  )
}

export function DriverCollectCards() {
  const onRoad = useCollectedOnRoad()

  useEffect(() => {
    const root = document.querySelector("[data-driver-stops]")
    if (!(root instanceof HTMLElement)) return
    if (onRoad) {
      root.removeAttribute("data-driver-collecting")
      return
    }
    root.setAttribute("data-driver-collecting", "")
  }, [onRoad])

  return null
}
