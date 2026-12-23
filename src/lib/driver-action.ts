import { ARRIVED_METERS, confirmAllowed } from "./arrived.ts"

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
  radius?: number
  located?: boolean
}): "collect" | "confirm" | "go" {
  const phase = buttonAfterCollection(input)
  if (phase === "collect") return "collect"
  const located = input.located ?? input.meters != null
  if (confirmAllowed({ meters: input.meters, radius: ARRIVED_METERS, located })) return "confirm"
  return "go"
}

export function customerStopButton(input: {
  driving: boolean
  collected: boolean
  photographed: boolean
  meters: number | null
  radius?: number
  located?: boolean
}): "collect" | "confirm" | "go" {
  // The delivery note is photographed at the bakery. After the customer goods
  // are collected, the stop must offer Go or Confirm even if that photo flag is missing.
  return stopButton({
    ...input,
    photographed: input.collected || input.photographed,
  })
}
