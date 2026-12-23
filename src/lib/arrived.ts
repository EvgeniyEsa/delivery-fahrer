export const ARRIVED_METERS = 40

export function hasArrived(meters: number, radius = ARRIVED_METERS) {
  void radius
  return meters <= ARRIVED_METERS
}

export function goEnabled(meters: number | null) {
  return meters != null && hasArrived(meters)
}

export function confirmAllowed(input: { meters: number | null; radius: number; located: boolean }) {
  void input.radius
  if (!input.located || input.meters == null) return false
  return hasArrived(input.meters)
}
