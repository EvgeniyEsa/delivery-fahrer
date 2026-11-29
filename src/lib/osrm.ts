const OSRM = "https://router.project-osrm.org/route/v1/driving"
const CHUNK = 80

type OsrmResponse = {
  routes?: Array<{
    geometry?: { coordinates?: Array<[number, number]> }
  }>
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
    const response = await fetch(
      `${OSRM}/${coordinates}?overview=full&geometries=geojson`,
      { cache: "no-store" },
    )
    if (!response.ok) return null
    const data = (await response.json()) as OsrmResponse
    const part = data.routes?.[0]?.geometry?.coordinates
    if (!part || part.length < 2) return null
    const converted = part.map(
      ([longitude, latitude]) => [latitude, longitude] as [number, number],
    )
    line.push(...(line.length > 0 ? converted.slice(1) : converted))
  }

  return line.length > points.length ? line : null
}
