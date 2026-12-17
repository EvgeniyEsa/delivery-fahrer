"use client"

import { useMemo, useState } from "react"

export function ProductNameField({
  name,
  defaultValue = "",
  suggestions,
  label,
  placeholder,
  onValueChange,
}: {
  name: string
  defaultValue?: string
  suggestions: string[]
  label: string
  placeholder?: string
  onValueChange?: (value: string) => void
}) {
  const [value, setValue] = useState(defaultValue)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const matches = useMemo(() => productNameHints(suggestions, value), [suggestions, value])
  const visible = open && matches.length > 0

  function pick(next: string) {
    setValue(next)
    onValueChange?.(next)
    setOpen(false)
    setActive(-1)
  }

  return (
    <div className="relative min-w-48 flex-1">
      <input
        name={name}
        value={value}
        placeholder={placeholder}
        aria-label={label}
        aria-autocomplete="list"
        aria-expanded={visible}
        autoComplete="off"
        className="h-11 w-full rounded-lg border border-input bg-transparent px-3 text-sm"
        onChange={(event) => {
          setValue(event.target.value)
          onValueChange?.(event.target.value)
          setOpen(true)
          setActive(-1)
        }}
        onBlur={() => setOpen(false)}
        onKeyDown={(event) => {
          if (!visible) return
          if (event.key === "ArrowDown") {
            event.preventDefault()
            setActive((current) => (current + 1) % matches.length)
          } else if (event.key === "ArrowUp") {
            event.preventDefault()
            setActive((current) => (current <= 0 ? matches.length - 1 : current - 1))
          } else if (event.key === "Enter" && active >= 0) {
            event.preventDefault()
            pick(matches[active] ?? value)
          } else if (event.key === "Escape") {
            setOpen(false)
            setActive(-1)
          }
        }}
      />
      {visible ? (
        <ul className="absolute top-12 z-20 max-h-60 w-full overflow-auto rounded-lg border border-input bg-popover py-1 text-sm shadow-md">
          {matches.map((item, index) => (
            <li key={item}>
              <button
                type="button"
                className={`block w-full px-3 py-2 text-left ${index === active ? "bg-accent" : ""}`}
                onMouseDown={(event) => {
                  event.preventDefault()
                  pick(item)
                }}
              >
                {item}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}

export function productNameHints(suggestions: string[], value: string) {
  const parts = fold(value).split(/\s+/).filter(Boolean)
  if (parts.length === 0) return []
  const ranked = suggestions.flatMap((item) => {
    const folded = fold(item)
    if (folded === parts.join(" ")) return []
    const hits = parts.filter((part) => folded.includes(part)).length
    if (hits === 0) return []
    return [{ item, hits, all: hits === parts.length }]
  })
  const full = ranked.filter((item) => item.all)
  const chosen = (full.length > 0 ? full : ranked).sort(
    (left, right) => right.hits - left.hits || left.item.localeCompare(right.item, "de"),
  )
  return chosen.slice(0, 8).map((item) => item.item)
}

function fold(value: string) {
  return value
    .trim()
    .toLocaleLowerCase("de-DE")
    .replaceAll("ß", "ss")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
}
