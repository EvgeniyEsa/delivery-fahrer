export const ARRIVED_METERS = 30

export function hasArrived(meters: number) {
  return meters <= ARRIVED_METERS
}
