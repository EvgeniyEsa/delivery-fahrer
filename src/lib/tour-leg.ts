export type LegBakery = "Heidbüchel" | "Moss" | "Kockartz"

export type LegStop = {
  id: string
  pickup: LegBakery | ""
  done: boolean
  latitude: number | null
  longitude: number | null
}

export function earlierCustomerDelivered(
  stops: readonly LegStop[],
  stopId: string,
  locallyDone: ReadonlySet<string> = new Set(),
) {
  const index = stops.findIndex((stop) => stop.id === stopId)
  if (index <= 0) return false
  for (const stop of stops.slice(0, index)) {
    if (stop.pickup) continue
    if (stop.done || locallyDone.has(stop.id)) return true
  }
  return false
}

export function customerOnTheWay(input: { activeLeg: boolean }) {
  return input.activeLeg
}

export function stopToOpen(input: {
  stops: readonly LegStop[]
  openId: string | null
  here: { latitude: number; longitude: number } | null
  hold?: boolean
}): string | null {
  void input.here
  const current = input.stops.find((stop) => stop.id === input.openId)
  if ((input.hold || input.openId) && current && !current.done) return input.openId
  return input.stops.find((stop) => !stop.done)?.id ?? null
}

export function stopToRestore(input: { stops: readonly LegStop[]; savedId: string | null }) {
  const first = input.stops.find((stop) => !stop.done)?.id ?? null
  if (!input.savedId) return first
  const index = input.stops.findIndex((stop) => stop.id === input.savedId)
  if (index < 0) return first
  const saved = input.stops[index]
  if (!saved || saved.done) return first
  if (input.stops.slice(0, index).some((stop) => !stop.done)) return first
  return saved.id
}

export function nextLeg(stops: readonly LegStop[], bakery: LegBakery): LegStop | null {
  const index = stops.findIndex((stop) => stop.pickup === bakery)
  if (index < 0) return null
  for (const stop of stops.slice(index + 1)) {
    if (!stop.done) return stop
  }
  return null
}

export function mapsDirection(destination: string) {
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}&travelmode=driving`
}

export function openMaps(destination: string) {
  if (!destination || typeof document === "undefined") return
  const q = encodeURIComponent(destination)
  const agent = typeof navigator === "undefined" ? "" : navigator.userAgent
  const android = /Android/i.test(agent)
  const apple = /iPhone|iPad|iPod/i.test(agent)
  const href = android
    ? `intent://maps.google.com/maps?daddr=${q}&dirflg=d#Intent;scheme=https;package=com.google.android.apps.maps;end`
    : apple
      ? `maps://?daddr=${q}&dirflg=d`
      : mapsDirection(destination)
  const link = document.createElement("a")
  link.href = href
  link.rel = "noopener noreferrer"
  if (!android) link.target = "_blank"
  document.body.appendChild(link)
  link.click()
  link.remove()
}
