"use client"

import { useRef, type ComponentProps, type PointerEvent } from "react"

export function StableDetails({ style, onPointerDown, ...props }: ComponentProps<"details">) {
  const lock = useRef(0)

  function hold(event: PointerEvent<HTMLDetailsElement>) {
    const summary = event.currentTarget.querySelector("summary")
    if (!summary || !(event.target instanceof Node) || !summary.contains(event.target)) return
    const startY = event.clientY
    const top = summary.getBoundingClientRect().top
    let moved = false
    const movedAway = (move: globalThis.PointerEvent) => {
      if (Math.abs(move.clientY - startY) > 6) moved = true
    }
    const finish = () => {
      window.removeEventListener("pointermove", movedAway)
      window.removeEventListener("pointercancel", cancel)
      if (!moved) keepSummaryInPlace(summary, top, lock)
    }
    const cancel = () => {
      moved = true
      window.removeEventListener("pointermove", movedAway)
      window.removeEventListener("pointerup", finish)
    }
    window.addEventListener("pointermove", movedAway, { passive: true })
    window.addEventListener("pointerup", finish, { once: true })
    window.addEventListener("pointercancel", cancel, { once: true })
  }

  return (
    <details
      {...props}
      style={{ overflowAnchor: "none", ...style }}
      onPointerDown={(event) => {
        onPointerDown?.(event)
        hold(event)
      }}
    />
  )
}

function keepSummaryInPlace(
  summary: HTMLElement,
  top: number,
  lock: { current: number },
) {
  const id = lock.current + 1
  lock.current = id
  let frames = 0
  const correct = () => {
    if (lock.current !== id) return
    const delta = summary.getBoundingClientRect().top - top
    if (Math.abs(delta) > 1) {
      const scroller = scrollingParent(summary)
      if (scroller) scroller.scrollTop += delta
      else window.scrollBy(0, delta)
    }
    frames += 1
    if (frames < 12) requestAnimationFrame(correct)
  }
  requestAnimationFrame(correct)
}

function scrollingParent(node: HTMLElement) {
  let current = node.parentElement
  while (current && current !== document.body && current !== document.documentElement) {
    const style = getComputedStyle(current)
    if (
      /(auto|scroll|overlay)/.test(style.overflowY) &&
      current.scrollHeight > current.clientHeight + 1
    ) {
      return current
    }
    current = current.parentElement
  }
  return null
}
