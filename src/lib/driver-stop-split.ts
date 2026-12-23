export const DRIVER_SPLIT_MIN = 0.22
export const DRIVER_SPLIT_MAX = 0.78
export const DRIVER_SPLIT_HANDLE = 6

export function clampDriverSplit(ratio: number) {
  if (!Number.isFinite(ratio)) return 0.55
  return Math.min(DRIVER_SPLIT_MAX, Math.max(DRIVER_SPLIT_MIN, ratio))
}

export function clampSplitForFullCard(ratio: number, cardHeight: number, available: number) {
  const next = clampDriverSplit(ratio)
  if (!(available > 0) || !(cardHeight > 0)) return next
  const maxMap = Math.min(DRIVER_SPLIT_MAX, Math.max(DRIVER_SPLIT_MIN, 1 - cardHeight / available))
  return Math.min(next, maxMap)
}

export function driverFitMapMin(viewHeight: number, handleHeight = DRIVER_SPLIT_HANDLE) {
  if (!(viewHeight > 0)) return 0
  return Math.max(1, Math.round((viewHeight - handleHeight) * DRIVER_SPLIT_MIN))
}

export function driverFitMapMax(viewHeight: number, handleHeight = DRIVER_SPLIT_HANDLE) {
  if (!(viewHeight > 0)) return 0
  const minCard = Math.max(1, Math.round((viewHeight - handleHeight) * DRIVER_SPLIT_MIN))
  return Math.max(driverFitMapMin(viewHeight, handleHeight), Math.round(viewHeight - handleHeight - minCard))
}

export function driverFitMapRoom(viewHeight: number, cardHeight: number, handleHeight = DRIVER_SPLIT_HANDLE) {
  if (!(viewHeight > 0)) return 0
  const leftover = Math.round(viewHeight - Math.max(0, cardHeight) - handleHeight)
  if (leftover > 0) return leftover
  return driverFitMapMax(viewHeight, handleHeight)
}

export function driverFitMapHeight(input: {
  viewHeight: number
  cardHeight: number
  handleHeight?: number
  requestedMap?: number | null
}) {
  const handleHeight = input.handleHeight ?? DRIVER_SPLIT_HANDLE
  const leftover = Math.round(input.viewHeight - Math.max(0, input.cardHeight) - handleHeight)
  const room = driverFitMapRoom(input.viewHeight, input.cardHeight, handleHeight)
  const fallback = leftover > 0 ? leftover : driverFitMapMin(input.viewHeight, handleHeight)
  if (input.requestedMap == null || !Number.isFinite(input.requestedMap)) return fallback
  const floor = leftover > 0 ? 0 : driverFitMapMin(input.viewHeight, handleHeight)
  return Math.min(room, Math.max(floor, Math.round(input.requestedMap)))
}

export function driverFitCardPaneHeight(viewHeight: number, mapHeight: number, handleHeight = DRIVER_SPLIT_HANDLE) {
  if (!(viewHeight > 0)) return 0
  return Math.max(1, Math.round(viewHeight - Math.max(0, mapHeight) - handleHeight))
}

export function driverFitCardFits(viewHeight: number, cardHeight: number, mapHeight: number, handleHeight = DRIVER_SPLIT_HANDLE) {
  return cardHeight + mapHeight + handleHeight <= viewHeight + 1
}

export function driverFitMapFromDrag(input: {
  startMap: number
  startX: number
  startY: number
  x: number
  y: number
  viewHeight: number
  cardHeight: number
  handleHeight?: number
}) {
  const dx = input.x - input.startX
  const dy = input.y - input.startY
  const horizontal = Math.abs(dx) >= Math.abs(dy)
  const delta = horizontal ? dx : dy
  return driverFitMapHeight({
    viewHeight: input.viewHeight,
    cardHeight: input.cardHeight,
    handleHeight: input.handleHeight,
    requestedMap: input.startMap + delta,
  })
}

export function driverSplitFromDrag(input: {
  startRatio: number
  startX: number
  startY: number
  x: number
  y: number
  width: number
  height: number
}) {
  const dx = input.x - input.startX
  const dy = input.y - input.startY
  const horizontal = Math.abs(dx) >= Math.abs(dy)
  const span = horizontal ? input.width : input.height
  const delta = horizontal ? dx : dy
  if (!(span > 0)) return clampDriverSplit(input.startRatio)
  return clampDriverSplit(input.startRatio + delta / span)
}

export function goodsSwipeCloses(input: { startY: number; y: number; startX: number; x: number }) {
  const dy = input.y - input.startY
  const dx = input.x - input.startX
  return dy >= 48 && Math.abs(dy) > Math.abs(dx)
}
