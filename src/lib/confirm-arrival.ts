import { confirmOdometerText } from "./confirm-odometer.ts"

export function confirmArrivalLabel(arrival: string, phrase: string) {
  const time = arrival.trim()
  if (!time || !phrase.includes("{time}")) return ""
  return phrase.replace("{time}", time)
}

export function confirmButtonMeta(meters: number | null, arrival: string) {
  return [confirmOdometerText(meters), arrival.trim()].filter(Boolean).join(" ")
}
