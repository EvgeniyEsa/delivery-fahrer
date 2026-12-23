export const DRIVER_MAP_GRAPHITE = "#3a3d42"
export const DRIVER_MAP_GREEN = "#1f7a3a"
export const DRIVER_MAP_YELLOW = "#c9a227"
export const DRIVER_MAP_RED = "#b42318"
export const DRIVER_MAP_RED_DEEP = "#7f1d1d"
export const DRIVER_MAP_YELLOW_MS = 120_000
export const DRIVER_MAP_LATE_FULL_MS = 15 * 60_000

export type DriverMapBand = "graphite" | "green" | "yellow" | "red"

export type DriverMapTone = {
  band: DriverMapBand
  color: string
  lateMs: number
  intensity: number
}

function mixHex(from: string, to: string, amount: number) {
  const parse = (hex: string) => [
    Number.parseInt(hex.slice(1, 3), 16),
    Number.parseInt(hex.slice(3, 5), 16),
    Number.parseInt(hex.slice(5, 7), 16),
  ]
  const left = parse(from)
  const right = parse(to)
  const t = Math.max(0, Math.min(1, amount))
  const channel = (index: number) =>
    Math.round((left[index] ?? 0) + ((right[index] ?? 0) - (left[index] ?? 0)) * t)
      .toString(16)
      .padStart(2, "0")
  return `#${channel(0)}${channel(1)}${channel(2)}`
}

export function driverMapLateness(input: { arrivalMs: number | null; nowMs: number }) {
  if (input.arrivalMs == null || !Number.isFinite(input.arrivalMs) || !Number.isFinite(input.nowMs)) return 0
  return Math.max(0, input.nowMs - input.arrivalMs)
}

export function driverMapTone(input: { arrivalMs: number | null; nowMs: number }): DriverMapTone {
  if (input.arrivalMs == null || !Number.isFinite(input.arrivalMs) || !Number.isFinite(input.nowMs)) {
    return { band: "graphite", color: DRIVER_MAP_GRAPHITE, lateMs: 0, intensity: 0 }
  }
  const slack = input.arrivalMs - input.nowMs
  if (slack > DRIVER_MAP_YELLOW_MS) {
    return { band: "green", color: DRIVER_MAP_GREEN, lateMs: 0, intensity: 0 }
  }
  if (slack >= 0) {
    return { band: "yellow", color: DRIVER_MAP_YELLOW, lateMs: 0, intensity: 0 }
  }
  const lateMs = -slack
  const intensity = Math.min(1, lateMs / DRIVER_MAP_LATE_FULL_MS)
  return {
    band: "red",
    color: mixHex(DRIVER_MAP_RED, DRIVER_MAP_RED_DEEP, intensity),
    lateMs,
    intensity,
  }
}
