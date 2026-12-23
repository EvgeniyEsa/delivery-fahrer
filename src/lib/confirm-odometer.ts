import { ARRIVED_METERS } from "./arrived.ts"

export function confirmOdometerText(meters: number | null) {
  if (meters == null || !Number.isFinite(meters)) return ""
  return `${Math.round(meters)} m`
}

export function confirmFillStart(start: number | null, meters: number | null) {
  if (meters == null || !Number.isFinite(meters)) return start
  if (start == null || !Number.isFinite(start)) return meters
  return Math.max(start, meters)
}

export function confirmFillPercent(meters: number | null, start: number | null) {
  if (meters == null || !Number.isFinite(meters)) return 0
  if (meters <= ARRIVED_METERS) return 100
  if (start == null || !Number.isFinite(start) || start <= ARRIVED_METERS) return 0
  const span = start - ARRIVED_METERS
  const left = Math.max(0, meters - ARRIVED_METERS)
  const filled = Math.max(0, Math.min(span, span - left))
  return Math.round((filled / span) * 100)
}
