"use client"

import { useLayoutEffect, useRef, type ReactNode } from "react"

const START = 14
const SMALLEST = 11
const WIDE = 1024

export function FitHeight({ children }: { children: ReactNode }) {
  const frame = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const el = frame.current
    if (!el) return

    const fit = () => {
      if (window.innerWidth < WIDE) {
        el.style.fontSize = ""
        return
      }
      el.style.fontSize = `${START}px`
      const available = window.innerHeight - el.getBoundingClientRect().top - 16
      let size = START
      for (let step = 0; step < 6; step += 1) {
        if (el.scrollHeight === 0 || el.scrollHeight <= available || size <= SMALLEST) break
        size = Math.max(SMALLEST, Math.round(size * (available / el.scrollHeight) * 10) / 10)
        el.style.fontSize = `${size}px`
      }
    }

    fit()
    window.addEventListener("resize", fit)
    return () => window.removeEventListener("resize", fit)
  }, [children])

  return (
    <div ref={frame} className="w-full min-w-0 text-sm leading-snug">
      {children}
    </div>
  )
}
