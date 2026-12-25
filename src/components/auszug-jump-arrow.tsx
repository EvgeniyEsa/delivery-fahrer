"use client"

import { useEffect, useState } from "react"

import { auszugLineSelector } from "@/lib/finance-auszug"
import { AUSZUG_JUMP_EVENT, auszugListTopSelector, readAuszugJumpColumn, readAuszugJumpTarget } from "@/lib/auszug-jump"

export function AuszugJumpArrow() {
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const sync = () => setVisible(listTopIsAbove())
    sync()
    window.addEventListener("scroll", sync, { passive: true })
    window.addEventListener(AUSZUG_JUMP_EVENT, sync)
    return () => {
      window.removeEventListener("scroll", sync)
      window.removeEventListener(AUSZUG_JUMP_EVENT, sync)
    }
  }, [])

  if (!visible) return null

  return (
    <button
      type="button"
      data-auszug-jump-up=""
      aria-label="К выбранному чеку"
      title="К выбранному чеку"
      className="fixed bottom-4 right-4 z-40 flex h-12 w-12 items-center justify-center rounded-full bg-foreground text-2xl text-background shadow-md"
      onClick={() => scrollToChosenAuszugLine()}
    >
      ↑
    </button>
  )
}

function listTopIsAbove() {
  const list = document.querySelector(auszugListTopSelector(readAuszugJumpColumn()))
  if (list instanceof HTMLElement) return list.getBoundingClientRect().top < 0
  return window.scrollY > 240
}

function scrollToChosenAuszugLine() {
  const lineId = readAuszugJumpTarget()
  if (lineId) {
    const row = document.querySelector(auszugLineSelector(lineId))
    if (row instanceof HTMLElement) {
      row.scrollIntoView({ behavior: "smooth", block: "center" })
      return
    }
  }
  const list = document.querySelector(auszugListTopSelector(readAuszugJumpColumn()))
  if (list instanceof HTMLElement) {
    list.scrollIntoView({ behavior: "smooth", block: "start" })
    return
  }
  window.scrollTo({ top: 0, behavior: "smooth" })
}
