"use client"

import { useRouter } from "next/navigation"
import { useEffect, useState } from "react"

import { fillMissingAmazonItems } from "@/app/(dashboard)/amazon/orders/actions"

export function AmazonItemsFill({ orderIds, missing }: { orderIds: string[]; missing: number }) {
  const router = useRouter()
  const [left, setLeft] = useState(missing)
  const [error, setError] = useState("")
  const key = orderIds.join(",")

  useEffect(() => {
    setLeft(missing)
    setError("")
    if (missing <= 0) return
    let stop = false
    const ids = key ? key.split(",") : []
    void (async () => {
      let remaining = missing
      while (!stop && remaining > 0) {
        const result = await fillMissingAmazonItems(ids)
        if (stop) return
        if (!result.ok) {
          setError(result.error)
          return
        }
        remaining = result.remaining
        setLeft(remaining)
        router.refresh()
      }
    })()
    return () => {
      stop = true
    }
  }, [key, missing, router])

  if (error) return <p className="text-sm text-destructive">{error}</p>
  if (left <= 0) return null
  return <p className="text-sm text-muted-foreground">Названия подтягиваются. Без названия пока {left}.</p>
}
