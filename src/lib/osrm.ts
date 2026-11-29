const OSRM = "https://router.project-osrm.org/route/v1/driving"
const OSRM_TABLE = "https://router.project-osrm.org/table/v1/driving"
const CHUNK = 80
const TABLE_CHUNK = 40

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
