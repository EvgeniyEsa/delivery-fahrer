import { haversineMeters } from "./route-straight.ts"

export function remainingStopMeters(
  here: { latitude: number; longitude: number } | null,
  stop: { latitude: number | null; longitude: number | null },
) {
  if (!here || stop.latitude == null || stop.longitude == null) return null
  if (![here.latitude, here.longitude, stop.latitude, stop.longitude].every(Number.isFinite)) return null
  return Math.round(
    haversineMeters(here, { latitude: stop.latitude, longitude: stop.longitude }),
  )
}

export function formatRemainingMeters(meters: number | null) {
  if (meters == null || !Number.isFinite(meters) || meters < 0) return ""
  return `${Math.round(meters)} m`
}

export function routeArrivalMs(durationSeconds: number, nowMs: number) {
  if (!(durationSeconds > 0) || !Number.isFinite(durationSeconds) || !Number.isFinite(nowMs)) return null
  return nowMs + durationSeconds * 1000
}

export function formatRouteArrival(durationSeconds: number, nowMs: number, locale = "de-DE") {
  const arrival = routeArrivalMs(durationSeconds, nowMs)
  if (arrival == null) return ""
  return new Intl.DateTimeFormat(locale, {
    timeZone: "Europe/Berlin",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(arrival))
}
