"use client"

import { useEffect, useState } from "react"

import { readTourProgress } from "@/app/order/[token]/actions"

export function TourProgress({
  token,
  day,
  initial,
}: {
  token: string
  day: string
  initial: string
}) {
  const [text, setText] = useState(initial)

  useEffect(() => {
    let stop = false
    async function refresh() {
      const next = await readTourProgress(token, day)
      if (!stop && next) setText(next)
    }
    const timer = window.setInterval(() => void refresh(), 20_000)
    return () => {
      stop = true
      window.clearInterval(timer)
    }
  }, [token, day])

  if (!text) return null
  return <p className="rounded-xl bg-sky-100 px-4 py-3 text-sky-950">{text}</p>
}
