import { ARRIVED_METERS, confirmAllowed } from "./arrived.ts"

export const DRIVER_STOP_MAP_RESTORE = "driver-stop-map-restore"

export function confirmPressAction(input: { meters: number | null; located: boolean }) {
  if (confirmAllowed({ meters: input.meters, radius: ARRIVED_METERS, located: input.located })) {
    return "confirm" as const
  }
  return "too-far" as const
}

export function confirmTooFarRestore(cardOpen: boolean) {
  return { reopenCard: !cardOpen, restoreMap: true as const }
}

export function confirmTooFarPlace(
  rect: { top: number; left: number; width: number; height: number } | null,
) {
  if (!rect) return null
  if (![rect.top, rect.left, rect.width, rect.height].every((value) => Number.isFinite(value))) return null
  if (rect.width <= 0 || rect.height <= 0) return null
  return { top: rect.top, left: rect.left, width: rect.width, height: rect.height }
}

export function restoreConfirmTooFarMap(stopId: string) {
  if (typeof document === "undefined" || !stopId) return
  const card = document.querySelector(`details[data-stop-id="${CSS.escape(stopId)}"]`)
  const plan = confirmTooFarRestore(card instanceof HTMLDetailsElement ? card.open : false)
  if (plan.reopenCard && card instanceof HTMLDetailsElement) card.open = true
  if (!plan.restoreMap || typeof window === "undefined") return
  window.dispatchEvent(new Event(DRIVER_STOP_MAP_RESTORE))
  window.requestAnimationFrame(() => {
    window.dispatchEvent(new Event(DRIVER_STOP_MAP_RESTORE))
  })
}
