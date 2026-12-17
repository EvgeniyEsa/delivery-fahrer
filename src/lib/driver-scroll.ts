export const DRIVER_SCROLL = { behavior: "smooth", block: "center" } as const

const HEADER_INSET = 8

export function driverScrollTarget(hasGo: boolean, hasConfirm: boolean) {
  if (hasGo) return "go"
  if (hasConfirm) return "confirm"
  return "card"
}

export function isLongDriverCard(itemCount: number, cardHeight: number, viewHeight: number) {
  return itemCount > 1 && cardHeight > viewHeight * 0.5
}

export function goScroll(input: {
  itemCount: number
  cardHeight: number
  viewHeight: number
  headerTop: number
  goTop: number
  goHeight: number
  scrollTop: number
}) {
  if (!isLongDriverCard(input.itemCount, input.cardHeight, input.viewHeight)) {
    return { kind: "nearest" as const }
  }
  const goCenter = input.goTop + input.goHeight / 2
  let delta = goCenter - input.viewHeight / 2
  if (input.headerTop - delta < HEADER_INSET) delta = input.headerTop - HEADER_INSET
  return { kind: "center-go" as const, top: input.scrollTop + delta }
}
