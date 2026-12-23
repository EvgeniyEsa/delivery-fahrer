const OSRM = "https://router.project-osrm.org/route/v1/driving"
const OSRM_TABLE = "https://router.project-osrm.org/table/v1/driving"
const CHUNK = 80
const TABLE_CHUNK = 40

type OsrmResponse = {
  routes?: Array<{
    distance?: number
    duration?: number
    geometry?: { coordinates?: Array<[number, number]> }
  }>
}

function roadLine(coordinates: Array<[number, number]> | undefined) {
  if (!coordinates || coordinates.length < 2) return null
  return coordinates.map(([longitude, latitude]) => [latitude, longitude] as [number, number])
}

// Always choose the shortest path: request alternatives and keep the smallest distance.
const OSRM_ROUTE_QUERY = "overview=full&geometries=geojson&alternatives=true"

export function shortestOsrmRoute<T extends { meters: number }>(routes: T[]): T | null {
  let best: T | null = null
  for (const route of routes) {
    if (!Number.isFinite(route.meters) || route.meters <= 0) continue
    if (!best || route.meters < best.meters) best = route
  }
  return best
}

function readOsrmRoutes(data: OsrmResponse) {
  return (data.routes ?? []).flatMap((route) => {
    const line = roadLine(route.geometry?.coordinates)
    const meters = typeof route.distance === "number" ? Math.round(route.distance) : 0
    const seconds = typeof route.duration === "number" ? Math.round(route.duration) : 0
    return line && meters > 0 ? [{ line, meters, seconds }] : []
  })
}

export async function osrmDrivingRoutes(
  points: Array<[latitude: number, longitude: number]>,
): Promise<Array<{ line: Array<[number, number]>; meters: number; seconds: number }>> {
  if (points.length !== 2) return []
  const coordinates = points.map(([latitude, longitude]) => `${longitude},${latitude}`).join(";")
  try {
    const response = await fetch(`${OSRM}/${coordinates}?${OSRM_ROUTE_QUERY}`, { cache: "no-store" })
    if (!response.ok) return []
    const data = (await response.json()) as OsrmResponse
    return readOsrmRoutes(data).sort((left, right) => left.meters - right.meters)
  } catch {
    return []
  }
}

export async function osrmDrivingPath(
  points: Array<[latitude: number, longitude: number]>,
): Promise<Array<[number, number]> | null> {
  if (points.length < 2) return null
  const line: Array<[number, number]> = []

  for (let start = 0; start < points.length - 1; start += CHUNK - 1) {
    const chunk = points.slice(start, start + CHUNK)
    if (chunk.length < 2) break
    const coordinates = chunk.map(([latitude, longitude]) => `${longitude},${latitude}`).join(";")
    const response = await fetch(`${OSRM}/${coordinates}?${OSRM_ROUTE_QUERY}`, { cache: "no-store" })
    if (!response.ok) return null
    const data = (await response.json()) as OsrmResponse
    const shortest = shortestOsrmRoute(readOsrmRoutes(data))
    const converted = shortest?.line
    if (!converted || converted.length < 2) return null
    line.push(...(line.length > 0 ? converted.slice(1) : converted))
  }

  return line.length > points.length ? line : null
}

type OsrmTableResponse = {
  code?: string
  durations?: Array<Array<number | null>>
}

export async function osrmDurationTable(
  points: Array<[latitude: number, longitude: number]>,
): Promise<Array<Array<number | null>> | null> {
  if (points.length < 2) return null
  const matrix = points.map(() => points.map(() => null as number | null))

  for (let sourceStart = 0; sourceStart < points.length; sourceStart += TABLE_CHUNK) {
    for (let destinationStart = 0; destinationStart < points.length; destinationStart += TABLE_CHUNK) {
      const sources = points.slice(sourceStart, sourceStart + TABLE_CHUNK)
      const destinations = points.slice(destinationStart, destinationStart + TABLE_CHUNK)
      const sameBlock = sourceStart === destinationStart
      const block = sameBlock ? sources : [...sources, ...destinations]
      const sourceIndex = sources.map((_, index) => index).join(";")
      const destinationIndex = (sameBlock ? sources : destinations)
        .map((_, index) => (sameBlock ? index : sources.length + index))
        .join(";")
      const coordinates = block
        .map(([latitude, longitude]) => `${longitude},${latitude}`)
        .join(";")
      let response: Response
      try {
        response = await fetch(
          `${OSRM_TABLE}/${coordinates}?annotations=duration&sources=${sourceIndex}&destinations=${destinationIndex}`,
          { cache: "no-store", signal: AbortSignal.timeout(8000) },
        )
      } catch {
        return null
      }
      if (!response.ok) return null
      const data = (await response.json()) as OsrmTableResponse
      if (data.code !== "Ok" || !data.durations) return null
      data.durations.forEach((row, rowIndex) => {
        row.forEach((value, columnIndex) => {
          const target = matrix[sourceStart + rowIndex]
          if (target) target[destinationStart + columnIndex] = value
        })
      })
    }
  }

  return matrix
}
