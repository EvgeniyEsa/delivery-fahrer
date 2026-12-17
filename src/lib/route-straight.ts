export const depot = {
  id: "depot",
  name: "Brötli",
  address: "Wolferskaul 4, 52078 Aachen",
  latitude: 50.7475055,
  longitude: 6.15996,
}

export type RouteStop = {
  id: string
  address: string
  longitude: number
  latitude: number
}

export type RouteGeometry = {
  type: "LineString"
  coordinates: Array<[longitude: number, latitude: number]>
}

export type PlannedRoute = {
  stops: RouteStop[]
  distanceMeters: number
  durationSeconds: number
  geometry: RouteGeometry | null
  roadRoute: boolean
}

const CITY_SPEED_METERS_PER_SECOND = 28_000 / 3600
export const STOP_SERVICE_SECONDS = 4 * 60

export function haversineMeters(
  from: { latitude: number; longitude: number },
  to: { latitude: number; longitude: number },
) {
  const earthRadius = 6_371_000
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180
  const latitudeDelta = toRadians(to.latitude - from.latitude)
  const longitudeDelta = toRadians(to.longitude - from.longitude)
  const fromLatitude = toRadians(from.latitude)
  const toLatitude = toRadians(to.latitude)
  const haversine =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(fromLatitude) *
      Math.cos(toLatitude) *
      Math.sin(longitudeDelta / 2) ** 2

  return 2 * earthRadius * Math.asin(Math.min(1, Math.sqrt(haversine)))
}

export function measureOrderedRoute(stops: RouteStop[]): PlannedRoute {
  const loop = [
    {
      id: depot.id,
      address: depot.address,
      latitude: depot.latitude,
      longitude: depot.longitude,
    },
    ...stops,
    {
      id: depot.id,
      address: depot.address,
      latitude: depot.latitude,
      longitude: depot.longitude,
    },
  ]
  let distanceMeters = 0

  for (let index = 1; index < loop.length; index += 1) {
    const previous = loop[index - 1]
    const current = loop[index]
    if (!previous || !current) continue
    distanceMeters += haversineMeters(previous, current)
  }

  return {
    stops,
    distanceMeters,
    durationSeconds:
      distanceMeters / CITY_SPEED_METERS_PER_SECOND +
      stops.length * STOP_SERVICE_SECONDS,
    geometry: {
      type: "LineString",
      coordinates: loop.map((stop) => [stop.longitude, stop.latitude]),
    },
    roadRoute: false,
  }
}
