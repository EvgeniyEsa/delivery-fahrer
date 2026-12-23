export const DRIVER_FIT_PEEK = 1

export function driverFitPeekScroll(peekDocumentTop: number) {
  if (!Number.isFinite(peekDocumentTop)) return 0
  return Math.max(0, Math.round(peekDocumentTop))
}

export function driverFitVisiblePeeks(input: {
  peekTops: readonly number[]
  viewTop: number
  viewHeight: number
}) {
  const viewBottom = input.viewTop + input.viewHeight
  return input.peekTops.filter((top) => top >= input.viewTop - 1 && top < viewBottom).length
}

export function placeDriverFitPeek(
  fit: HTMLElement,
  scroll: (top: number) => void = (top) => window.scrollTo(0, top),
) {
  const documentTop = fit.getBoundingClientRect().top + window.scrollY
  scroll(driverFitPeekScroll(documentTop))
}
