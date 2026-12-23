export const DRIVER_MAP_HOME_ZOOM = 16
export const DRIVER_MAP_RECENTER = "driver-map-recenter"

export function mapHomeView(here: { latitude: number; longitude: number } | null) {
  if (!here) return null
  if (![here.latitude, here.longitude].every(Number.isFinite)) return null
  return { latitude: here.latitude, longitude: here.longitude, zoom: DRIVER_MAP_HOME_ZOOM }
}

export function mapNeedsRecenter(input: { zoom: number; homeZoom: number; shifted: boolean }) {
  if (![input.zoom, input.homeZoom].every(Number.isFinite)) return false
  return input.shifted || input.zoom !== input.homeZoom
}
