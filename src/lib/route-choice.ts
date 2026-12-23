export type RouteChoice = {
  line: Array<[number, number]>
  meters: number
  seconds?: number
}

export function rankRoutesByDistance(routes: RouteChoice[]) {
  return routes
    .filter((route) => route.line.length > 1 && Number.isFinite(route.meters) && route.meters > 0)
    .slice()
    .sort((left, right) => left.meters - right.meters)
}

export function nextRouteChoice(current: number, count: number, stopChanged: boolean) {
  if (stopChanged || count <= 0) return 0
  if (current >= 0 && current < count) return current
  return 0
}

export function formatRouteMeters(meters: number) {
  if (!(meters > 0)) return ""
  return meters >= 1000 ? `${(meters / 1000).toFixed(1).replace(".", ",")} km` : `${Math.round(meters)} m`
}
