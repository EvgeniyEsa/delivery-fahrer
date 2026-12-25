export const DRIVER_TOUR_SNAPSHOT = "driver-tour-snapshot"

export type DriverTourStop = {
  id: string
  customer: string
  address: string
}

export type DriverTourSnapshot = {
  day: string
  stops: DriverTourStop[]
}

export function readDriverTourSnapshot(storage: Pick<Storage, "getItem"> | null = defaultStorage()) {
  if (!storage) return null
  try {
    const raw = storage.getItem(DRIVER_TOUR_SNAPSHOT)
    if (!raw) return null
    const parsed = JSON.parse(raw) as DriverTourSnapshot
    if (!parsed || typeof parsed.day !== "string" || !Array.isArray(parsed.stops)) return null
    const stops = parsed.stops.filter(
      (stop) => stop && typeof stop.id === "string" && typeof stop.customer === "string" && typeof stop.address === "string",
    )
    return { day: parsed.day, stops }
  } catch {
    return null
  }
}

export function saveDriverTourSnapshot(
  snapshot: DriverTourSnapshot,
  storage: Pick<Storage, "setItem"> | null = defaultStorage(),
) {
  if (!storage || !snapshot.day) return false
  try {
    storage.setItem(
      DRIVER_TOUR_SNAPSHOT,
      JSON.stringify({
        day: snapshot.day,
        stops: snapshot.stops.map((stop) => ({
          id: stop.id,
          customer: stop.customer,
          address: stop.address,
        })),
      }),
    )
    return true
  } catch {
    return false
  }
}

function defaultStorage() {
  try {
    return typeof localStorage === "undefined" ? null : localStorage
  } catch {
    return null
  }
}
