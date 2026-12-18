import { ARRIVED_METERS, hasArrived } from "./arrived.ts"

export { ARRIVED_METERS }

export function buttonAfterCollection(input: {
  driving: boolean
  collected: boolean
  photographed: boolean
}) {
  // The open card is the current leg as soon as the morning list appears.
  // That is not a drive yet: Ware abgeholt stays until the delivery note photo.
  if (input.photographed && (input.collected || input.driving)) return "go"
  return "collect"
}

export function stopButton(input: {
  driving: boolean
  collected: boolean
  photographed: boolean
  meters: number | null
}): "collect" | "confirm" | "go" {
  const phase = buttonAfterCollection(input)
  if (phase === "collect") return "collect"
  if (input.meters != null && hasArrived(input.meters)) return "confirm"
  return "go"
}
