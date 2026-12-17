"use client"

import { useState } from "react"
import { Loader2 } from "lucide-react"

import { bakeryDayGoods, type DayBakeryGoods } from "@/app/(dashboard)/routes/actions"
import { Button } from "@/components/ui/button"
import { bakeryGoodsText } from "@/lib/bakery-goods-text"
import { formatDeliveryDay } from "@/lib/delivery-date"

const BAKERIES = ["Moss", "Kockartz", "Heidbüchel"] as const

export function DayBakeryGoodsButton({ day }: { day: string }) {
  const [open, setOpen] = useState(false)
  const [bakery, setBakery] = useState<(typeof BAKERIES)[number] | null>(null)
  const [goods, setGoods] = useState<DayBakeryGoods | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")
  const [copied, setCopied] = useState(false)
  const [copyError, setCopyError] = useState("")

  async function toggle() {
    if (open) {
      setOpen(false)
      return
    }
    setOpen(true)
    if (goods) return
    setPending(true)
    setError("")
    const result = await bakeryDayGoods(day)
    setPending(false)
    if (!result.ok) {
      setError(result.error)
      return
    }
    setGoods(result.goods)
  }

  const lines = bakery && goods ? goods[bakery] : []

  async function copyList() {
    if (!bakery || lines.length === 0) return
    setCopyError("")
    const text = bakeryGoodsText(bakery, lines)
    const ok = await writeClipboard(text)
    if (!ok) {
      setCopied(false)
      setCopyError("Не удалось скопировать.")
      return
    }
    setCopied(true)
    window.setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div className="flex flex-col gap-3">
      <Button type="button" variant="outline" disabled={!day || pending} onClick={() => void toggle()}>
        {pending ? <Loader2 className="animate-spin" /> : null}
        Все товары
      </Button>
      {open ? (
        <div className="flex flex-col gap-3 rounded-lg border px-3 py-3">
          <div className="flex flex-wrap gap-2">
            {BAKERIES.map((name) => (
              <Button
                key={name}
                type="button"
                variant={bakery === name ? "default" : "outline"}
                disabled={pending || !goods}
                onClick={() => {
                  setBakery(name)
                  setCopied(false)
                  setCopyError("")
                }}
              >
                {name}
              </Button>
            ))}
          </div>
          <Button type="button" disabled={!bakery || lines.length === 0} onClick={() => void copyList()}>
            {copied ? "Скопировано" : "Копировать"}
          </Button>
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          {copyError ? <p className="text-sm text-destructive">{copyError}</p> : null}
          {bakery && goods ? (
            lines.length === 0 ? (
              <p className="text-sm text-muted-foreground">На {formatDeliveryDay(day)} у {bakery} ничего нет.</p>
            ) : (
              <ul className="flex flex-col gap-1">
                {lines.map((line, index) => (
                  <li key={`${line.article}|${line.name}|${index}`} className="flex items-baseline justify-between gap-3 text-sm">
                    <span>
                      {line.article ? <span className="text-muted-foreground">{line.article} · </span> : null}
                      {line.name}
                    </span>
                    <span className="shrink-0 tabular-nums">× {line.quantity}</span>
                  </li>
                ))}
              </ul>
            )
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

async function writeClipboard(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const area = document.createElement("textarea")
    area.value = text
    area.setAttribute("readonly", "")
    area.style.position = "fixed"
    area.style.left = "-9999px"
    document.body.append(area)
    area.select()
    let ok = false
    try {
      ok = document.execCommand("copy")
    } catch {
      ok = false
    }
    area.remove()
    return ok
  }
}