/** Gebühr for a Nachbestellung. Other delivery prices stay on the customer card. */
export const NACHBESTELLUNG_GEBUEHR = 1.5

export const NACHBESTELLUNG_FEE_NOTE =
  "Wenn Sie die Ware trotzdem morgen erhalten möchten, obwohl Sie nach Feierabend bestellt haben, ist das möglich — es wird jedoch eine Gebühr als Nachbestellung berechnet. Oder Sie können die Ware für übermorgen bestellen, dann fällt keine Gebühr an."

export function nachbestellungGebuehr(input: {
  hasLines: boolean
  late: boolean
  extraDay: boolean
  portalOrder: boolean
}) {
  if (!input.hasLines) return 0
  if (input.late) return NACHBESTELLUNG_GEBUEHR
  return 0
}

export function nachbestellungChargeIsLate(input: {
  savedLate: boolean
  lateNow: boolean
  unchangedSavedOrder: boolean
}) {
  if (input.savedLate) return true
  if (input.unchangedSavedOrder) return false
  return input.lateNow
}
