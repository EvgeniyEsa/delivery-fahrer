import { isDeliveryReason } from "./delivery-reasons-parse.ts"

export { CANNOT_APPROACH_REASON, DELIVERY_REASON_CHOICES } from "./delivery-reasons-parse.ts"
export const GO_HOLD_MS = 3000

export function goPressAction(input: { heldMs: number; moved: boolean }) {
  if (input.moved) return "ignore" as const
  if (input.heldMs >= GO_HOLD_MS) return "open-reason" as const
  return "open-map" as const
}

export function reasonDialogConfirm(selected: string) {
  const reason = selected.trim()
  return isDeliveryReason(reason) ? reason : ""
}

export function manualDeliveryRow(input: { at: string; shopify: boolean; reason?: string }) {
  const reason = reasonDialogConfirm(input.reason ?? "")
  return reason
    ? { at: input.at, shopify: input.shopify, reason }
    : { at: input.at, shopify: input.shopify }
}
