import { createHash } from "node:crypto"

import { readDataText, writeDataText } from "@/lib/stored-json"
import { drivingPath, type RouteStop } from "@/lib/routing"

const ROAD_CACHE = "road-geometry.json"
const ROAD_CACHE_LIMIT = 30
const saved = new Set<string>()

type StoredRoad = { key: string; savedAt: string; path: Array<[number, number]> }

function roadKey(stops: RouteStop[]) {
  const body = stops
    .map((stop) => `${stop.latitude.toFixed(5)},${stop.longitude.toFixed(5)}`)
    .join(";")
  return createHash("sha256").update(body).digest("hex").slice(0, 20)
}

async function loadStoredRoad(key: string) {
  try {
    const parsed = JSON.parse(await readDataText(ROAD_CACHE)) as { entries?: StoredRoad[] }
    const found = parsed.entries?.find((entry) => entry.key === key)
    return found && found.path.length > 1 ? found.path : null
  } catch {
    return null
  }
}

async function persistRoad(key: string, path: Array<[number, number]>) {
  if (saved.has(key)) return
  saved.add(key)
  try {
    let entries: StoredRoad[] = []
    try {
      const parsed = JSON.parse(await readDataText(ROAD_CACHE)) as { entries?: StoredRoad[] }
      entries = Array.isArray(parsed.entries) ? parsed.entries : []
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error
    }
    if (entries.some((entry) => entry.key === key)) return
    const next = [{ key, savedAt: new Date().toISOString(), path }, ...entries].slice(
      0,
      ROAD_CACHE_LIMIT,
    )
    const wrote = await writeDataText(ROAD_CACHE, JSON.stringify({ entries: next }))
    if (!wrote) saved.delete(key)
  } catch (error) {
    saved.delete(key)
    console.error(
      "[route] road geometry was not saved",
      error instanceof Error ? error.message : error,
    )
  }
}

export async function storedDrivingPath(stops: RouteStop[]) {
  const path = await drivingPath(stops)
  const key = roadKey(stops)
  if (path.length > stops.length + 1) {
    void persistRoad(key, path)
    return path
  }
  return (await loadStoredRoad(key)) ?? path
}
