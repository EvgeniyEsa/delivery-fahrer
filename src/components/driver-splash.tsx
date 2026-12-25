"use client"

import { useEffect, useState } from "react"

export const driverSplashColor = "#3c3f46"

export function DriverSplash() {
  const [visible, setVisible] = useState(true)

  useEffect(() => {
    function sync() {
      const boot = (window as Window & { __driverFavicon?: { loading?: () => boolean } }).__driverFavicon
      if (boot && typeof boot.loading === "function") {
        setVisible(boot.loading())
        return
      }
      setVisible(true)
    }
    sync()
    const timer = window.setInterval(sync, 90)
    return () => window.clearInterval(timer)
  }, [])

  if (!visible) return null

  return (
    <div
      data-driver-splash=""
      className="fixed inset-0 z-[90] flex items-center justify-center"
      style={{ backgroundColor: driverSplashColor }}
      aria-hidden="true"
    >
      <style>{`html,body{background:${driverSplashColor}}@keyframes driver-splash-spin{to{transform:rotate(-360deg)}}#driver-splash-mark{animation:driver-splash-spin 1.8s linear infinite}`}</style>
      <img
        id="driver-splash-mark"
        src="/brand/brotli-mark.png"
        alt=""
        width={134}
        height={134}
        style={{ width: "min(168px, 46vw)", height: "auto", background: "transparent" }}
      />
    </div>
  )
}
