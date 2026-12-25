"use client"

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react"

type RepeatApi = {
  picking: boolean
  repeats: string[]
  begin: () => void
  showChoices: () => void
  cancel: () => void
  toggle: (day: string) => void
}

const RepeatContext = createContext<RepeatApi | null>(null)

export function AboRepeatProvider({
  day,
  min,
  max,
  children,
}: {
  day: string
  min: string
  max: string
  children: ReactNode
}) {
  const [picking, setPicking] = useState(false)
  const [repeats, setRepeats] = useState<string[]>([])

  useEffect(() => {
    setPicking(false)
    setRepeats([])
  }, [day])

  const begin = useCallback(() => {
    setPicking(true)
    requestAnimationFrame(() => {
      document.getElementById("abo-calendar")?.scrollIntoView({ behavior: "smooth", block: "start" })
    })
  }, [])
  const showChoices = useCallback(() => setPicking(true), [])
  const cancel = useCallback(() => setPicking(false), [])
  const toggle = useCallback(
    (date: string) => {
      if (date === day || date < min || date > max) return
      setRepeats((current) =>
        current.includes(date) ? current.filter((item) => item !== date) : [...current, date].sort(),
      )
    },
    [day, min, max],
  )
  const value = useMemo(
    () => ({ picking, repeats, begin, showChoices, cancel, toggle }),
    [picking, repeats, begin, showChoices, cancel, toggle],
  )

  return <RepeatContext.Provider value={value}>{children}</RepeatContext.Provider>
}

export function useAboRepeat() {
  return useContext(RepeatContext)
}
