import { haversineMeters } from "./route-straight.ts"

const CITY_SPEED_METERS_PER_SECOND = 28_000 / 3600

export function pathIsStraight(pathLength: number, pointCount: number) {
  return pathLength <= pointCount + 1
}

export function pathMeters(path: Array<[number, number]>) {
  let meters = 0
  for (let index = 1; index < path.length; index += 1) {
    const previous = path[index - 1]
    const current = path[index]
    if (!previous || !current) continue
    meters += haversineMeters(
      { latitude: previous[0], longitude: previous[1] },
      { latitude: current[0], longitude: current[1] },
    )
  }
  return Math.round(meters)
}

export function pathTravelMinutes(path: Array<[number, number]>) {
  const meters = pathMeters(path)
  if (meters <= 0) return 0
  return Math.max(1, Math.round(meters / CITY_SPEED_METERS_PER_SECOND / 60))
}

export function formatPathLeg(path: Array<[number, number]>) {
  const meters = pathMeters(path)
  if (meters <= 0) return ""
  const distance = meters >= 1000 ? `${(meters / 1000).toFixed(1).replace(".", ",")} km` : `${meters} m`
  return `${distance} · ${pathTravelMinutes(path)} min`
}

export function courseBearing(from: [number, number], to: [number, number]) {
  const fromLatitude = (from[0] * Math.PI) / 180
  const toLatitude = (to[0] * Math.PI) / 180
  const longitudeDelta = ((to[1] - from[1]) * Math.PI) / 180
  const y = Math.sin(longitudeDelta) * Math.cos(toLatitude)
  const x =
    Math.cos(fromLatitude) * Math.sin(toLatitude) -
    Math.sin(fromLatitude) * Math.cos(toLatitude) * Math.cos(longitudeDelta)
  return (Math.atan2(y, x) * 180) / Math.PI
}

export function normalizeCourse(degrees: number) {
  return ((degrees % 360) + 360) % 360
}

export function driverHeading(input: {
  heading: number | null
  previous: [number, number] | null
  current: [number, number] | null
}) {
  if (input.heading != null && Number.isFinite(input.heading)) return normalizeCourse(input.heading)
  if (!input.previous || !input.current) return null
  const moved = haversineMeters(
    { latitude: input.previous[0], longitude: input.previous[1] },
    { latitude: input.current[0], longitude: input.current[1] },
  )
  if (moved < 8) return null
  return normalizeCourse(courseBearing(input.previous, input.current))
}

export function mapRotation(mode: "north" | "heading", heading: number | null) {
  if (mode !== "heading" || heading == null) return 0
  return -normalizeCourse(heading)
}

export function followDriverCenter(here: { latitude: number; longitude: number } | null) {
  if (!here) return null
  return [here.latitude, here.longitude] as [number, number]
}

export function routeHoldKey(points: Array<{ id: string }>) {
  return points
    .filter((point) => point.id !== "driver")
    .map((point) => point.id)
    .join("|")
}

export function keepRoadLine(
  previous: { key: string; line: Array<[number, number]> } | null,
  incoming: Array<[number, number]>,
  pointCount: number,
  key: string,
) {
  if (!pathIsStraight(incoming.length, pointCount)) return incoming
  if (previous && previous.key === key && previous.line.length > incoming.length) return previous.line
  return incoming
}
