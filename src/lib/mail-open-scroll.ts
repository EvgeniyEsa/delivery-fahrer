export type MailScrollPlace = {
  overlay: number
  list: number
}

export function clampMailScroll(value: number) {
  if (!Number.isFinite(value) || value < 0) return 0
  return Math.round(value)
}

export function readMailScroll(
  overlay: { scrollTop: number } | null,
  list: { scrollTop: number } | null,
  windowScroll = 0,
): MailScrollPlace {
  return {
    overlay: overlay ? clampMailScroll(overlay.scrollTop) : clampMailScroll(windowScroll),
    list: list ? clampMailScroll(list.scrollTop) : 0,
  }
}

export function writeMailScroll(
  place: MailScrollPlace,
  overlay: { scrollTop: number } | null,
  list: { scrollTop: number } | null,
  setWindowScroll?: (top: number) => void,
) {
  const overlayTop = clampMailScroll(place.overlay)
  const listTop = clampMailScroll(place.list)
  if (overlay) overlay.scrollTop = overlayTop
  else setWindowScroll?.(overlayTop)
  if (list) list.scrollTop = listTop
}

export function shouldRememberMailScroll(openKey: string | null) {
  return !openKey
}
