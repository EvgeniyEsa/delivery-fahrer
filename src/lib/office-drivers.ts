import { readDataText } from "./stored-json.ts"

export type OfficeDriver = {
  id: string
  name: string
  current: boolean
}

const ID = /^[a-z0-9][a-z0-9-]{0,40}$/

export const FALLBACK_DRIVERS: OfficeDriver[] = [{ id: "current", name: "Водитель", current: true }]

export function parseOfficeDrivers(value: unknown): OfficeDriver[] {
  const list = Array.isArray(value)
    ? value
    : value && typeof value === "object" && Array.isArray((value as { drivers?: unknown }).drivers)
      ? (value as { drivers: unknown[] }).drivers
      : []
  const drivers: OfficeDriver[] = []
  const seen = new Set<string>()
  for (const item of list) {
    if (!item || typeof item !== "object") continue
    const row = item as { id?: unknown; name?: unknown; current?: unknown }
    const id = typeof row.id === "string" ? row.id.trim() : ""
    const name = typeof row.name === "string" ? row.name.trim() : ""
    if (!ID.test(id) || !name || seen.has(id)) continue
    seen.add(id)
    drivers.push({ id, name, current: row.current === true })
  }
  if (drivers.length > 0 && !drivers.some((driver) => driver.current)) drivers[0]!.current = true
  return drivers
}

export async function listOfficeDrivers(): Promise<OfficeDriver[]> {
  try {
    const drivers = parseOfficeDrivers(JSON.parse(await readDataText("drivers.json")))
    if (drivers.length > 0) return drivers
  } catch {
    // No roster yet: the office still has the driver who already works the tour.
  }
  return FALLBACK_DRIVERS.map((driver) => ({ ...driver }))
}

export function findOfficeDriver(drivers: OfficeDriver[], id: string) {
  return drivers.find((driver) => driver.id === id) ?? null
}

export function currentOfficeDriver(drivers: OfficeDriver[]) {
  return drivers.find((driver) => driver.current) ?? drivers[0] ?? FALLBACK_DRIVERS[0]!
}

export function driverPayPath(driverId: string) {
  return `/drivers/${driverId}/pay`
}
