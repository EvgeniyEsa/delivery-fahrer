export type SavedRoute = {
  stopIds: string[]
  distanceMeters: number
  durationSeconds: number
  geometry: Array<[number, number]>
  roadRoute: boolean
}

const DAY = /^\d{4}-\d{2}-\d{2}$/
const MAX_STOPS = 101
const MAX_POINTS = 20000

export function insertAfterNearest<T extends { latitude: number; longitude: number }>(stops: T[], extra: T) {
  if (stops.length === 0) return [extra]
  let best = 0
  let bestDistance = Number.POSITIVE_INFINITY
  for (let index = 0; index < stops.length; index += 1) {
    const stop = stops[index]!
    const distance = (stop.latitude - extra.latitude) ** 2 + (stop.longitude - extra.longitude) ** 2
    if (distance < bestDistance) {
      best = index
      bestDistance = distance
    }
  }
  const next = stops.slice()
  next.splice(best + 1, 0, extra)
  return next
}

export function routeNeedsRoadMeasure(geometryLength: number, roadRoute: boolean) {
  return !roadRoute || geometryLength <= 1
}

export function parseRoutePlans(value: unknown): Record<string, SavedRoute> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {}
  const plans: Record<string, SavedRoute> = {}
  for (const [day, item] of Object.entries(value)) {
    if (!DAY.test(day)) continue
    const saved = parseRoute(item)
    if (saved) plans[day] = saved
  }
  return plans
}

export function parseRoute(value: unknown): SavedRoute | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  if (!Array.isArray(record.stopIds) || record.stopIds.length === 0 || record.stopIds.length > MAX_STOPS) {
    return null
  }
  const stopIds = record.stopIds.flatMap((id) => {
    if (typeof id !== "string") return []
    const trimmed = id.trim()
    return trimmed ? [trimmed] : []
  })
  if (stopIds.length !== record.stopIds.length) return null
  const geometry = parseGeometry(record.geometry)
  if (!geometry) return null
  const distanceMeters = finiteNumber(record.distanceMeters)
  const durationSeconds = finiteNumber(record.durationSeconds)
  if (distanceMeters === null || durationSeconds === null) return null
  return {
    stopIds,
    distanceMeters,
    durationSeconds,
    geometry,
    roadRoute: record.roadRoute === true,
  }
}

function parseGeometry(value: unknown): Array<[number, number]> | null {
  if (!Array.isArray(value) || value.length > MAX_POINTS) return null
  const points: Array<[number, number]> = []
  for (const point of value) {
    if (!Array.isArray(point) || point.length !== 2) return null
    const longitude = finiteNumber(point[0])
    const latitude = finiteNumber(point[1])
    if (longitude === null || latitude === null) return null
    points.push([longitude, latitude])
  }
  return points
}

function finiteNumber(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : null
}
