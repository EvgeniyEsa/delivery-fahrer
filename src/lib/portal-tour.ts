export type PortalTourKind = "order" | "abo"

export type PortalTourStep = {
  id: string
  target: string
  fallback?: string
  title: string
  text: string
}

export type TourRect = {
  top: number
  bottom: number
  left: number
  right: number
  width: number
  height: number
}

export type TourView = {
  top: number
  bottom: number
  left: number
  right: number
  width: number
  height: number
}

export const PORTAL_TOUR_SEEN = "1"
export const PORTAL_TOUR_START = "portal-tour-start"
export const PORTAL_TOUR_REPEAT_OPEN = "portal-tour-repeat-open"
export const PORTAL_TOUR_REPEAT_CLOSE = "portal-tour-repeat-close"
export const PORTAL_TOUR_PAUSE_OPEN = "portal-tour-pause-open"
export const PORTAL_TOUR_PAUSE_FROM = "portal-tour-pause-from"
export const PORTAL_TOUR_PAUSE_TO = "portal-tour-pause-to"
export const PORTAL_TOUR_PAUSE_CLOSE = "portal-tour-pause-close"

export const PORTAL_TOUR_ORDER_STEPS: PortalTourStep[] = [
  {
    id: "day",
    target: "day",
    title: "Liefertag wählen",
    text: "Im Kalender tippen Sie den Tag an, an dem die Brötchen kommen sollen.",
  },
  {
    id: "bakery",
    target: "bakery",
    title: "Bäckerei wählen",
    text: "Tippen Sie eine Bäckerei. Danach sehen Sie nur deren Waren. Jede Bäckerei zählt als eine Lieferung.",
  },
  {
    id: "quantity",
    target: "quantity",
    title: "Menge einstellen",
    text: "Bei jedem Artikel stellen Sie die Menge ein. Brot können Sie geschnitten oder ganz wählen.",
  },
  {
    id: "prices",
    target: "prices",
    title: "Preise prüfen",
    text: "Hier stehen Waren, Lieferkosten und der Gesamtbetrag für diesen Tag.",
  },
  {
    id: "send",
    target: "send",
    title: "Bestellung senden",
    text: "Mit diesem Knopf senden Sie die Bestellung. Danach erscheint der Lieferschein. Die Tour selbst sendet nichts.",
  },
  {
    id: "invoices",
    target: "invoices",
    title: "Rechnung kommt später",
    text: "Die Rechnung erscheint nicht sofort. Nach dem Abrechnungszeitraum liegt sie unter Alle Rechnungen.",
  },
]

export const PORTAL_TOUR_ABO_STEPS: PortalTourStep[] = [
  {
    id: "day",
    target: "day",
    title: "Liefertag wählen",
    text: "Im Kalender tippen Sie den Tag an, an dem die Brötchen kommen sollen.",
  },
  {
    id: "bakery",
    target: "bakery",
    title: "Bäckerei wählen",
    text: "Tippen Sie eine Bäckerei unter dem Kalender. Danach sehen Sie nur deren Brötchen. Eine Bäckerei ist eine Lieferung.",
  },
  {
    id: "quantity",
    target: "quantity",
    title: "Menge einstellen",
    text: "Bei jedem Artikel stellen Sie die Menge ein. Brot können Sie geschnitten oder ganz wählen.",
  },
  {
    id: "prices",
    target: "prices",
    title: "Preise prüfen",
    text: "Hier stehen Waren, Lieferkosten und der Gesamtbetrag für diesen Tag.",
  },
  {
    id: "send",
    target: "send",
    title: "Bestellung senden",
    text: "Mit diesem Knopf senden Sie die Bestellung. Die Tour selbst sendet nichts.",
  },
  {
    id: "repeat",
    target: "repeat",
    title: "Nur dieser Tag oder alle gleichen Wochentage",
    text: "Tippen Sie Nur diesen Tag speichern oder die Taste für alle weiteren gleichen Wochentage. So kommen die Brötchen regelmäßig.",
  },
  {
    id: "pause-open",
    target: "pause-open",
    fallback: "pause",
    title: "Abo pausieren",
    text: "Tippen Sie Abo pausieren. Der Kalender der Pause öffnet sich. Die Tour speichert nichts.",
  },
  {
    id: "pause-from",
    target: "pause-from",
    fallback: "pause-open",
    title: "Beginn der Pause",
    text: "Tippen Sie den ersten Tag der Pause. An diesem Tag beginnt die Zeit ohne Lieferung.",
  },
  {
    id: "pause-to",
    target: "pause-to",
    fallback: "pause-open",
    title: "Ende der Pause",
    text: "Tippen Sie den letzten Tag der Pause. Die Tour speichert die Pause nicht.",
  },
  {
    id: "invoices",
    target: "invoices",
    title: "Rechnung kommt später",
    text: "Die Rechnung erscheint nicht sofort. Nach dem Monat liegt sie unter Alle Rechnungen.",
  },
]

export function portalTourSteps(kind: PortalTourKind) {
  return kind === "abo" ? PORTAL_TOUR_ABO_STEPS : PORTAL_TOUR_ORDER_STEPS
}

export function portalTourStorageKey(kind: PortalTourKind) {
  return kind === "abo" ? "brotli-portal-tour-abo" : "brotli-portal-tour-order"
}

export function portalTourShouldAutoStart(seen: string | null, force: boolean) {
  return force || seen !== PORTAL_TOUR_SEEN
}

export function portalTourSelector(name: string) {
  return `[data-tour="${name}"]`
}

export function resolveTourTarget(
  step: PortalTourStep,
  find: (name: string) => boolean,
) {
  if (find(step.target)) return step.target
  if (step.fallback && find(step.fallback)) return step.fallback
  return null
}

export function visibleTourSteps(
  steps: PortalTourStep[],
  find: (name: string) => boolean,
) {
  return steps.filter((step) => {
    if (step.id === "repeat") return find("repeat") || find("send")
    if (step.id === "pause-open" || step.id === "pause-from" || step.id === "pause-to") return find("pause")
    return resolveTourTarget(step, find) != null
  })
}

export function targetNeedsScroll(rect: TourRect, view: TourView, pad = 8) {
  return (
    rect.top < view.top + pad ||
    rect.bottom > view.bottom - pad ||
    rect.left < view.left + pad ||
    rect.right > view.right - pad
  )
}

export function tourScrollDelta(rect: TourRect, view: TourView, cardHeight: number, gap = 12) {
  const room = cardHeight + gap + 8
  if (!targetNeedsScroll(rect, view) && rect.bottom + room <= view.bottom) return 0
  const desiredTop = Math.max(view.top + 72, Math.min(rect.top, view.bottom - rect.height - room))
  return rect.top - desiredTop
}

export function tourCardPlace(
  target: TourRect,
  card: { width: number; height: number },
  view: TourView,
  gap = 12,
) {
  const minLeft = view.left + 8
  const maxLeft = view.left + view.width - card.width - 8
  const left = Math.min(Math.max(target.left, minLeft), Math.max(minLeft, maxLeft))
  const below = target.bottom + gap
  const above = target.top - gap - card.height
  let top = below
  if (below + card.height > view.bottom - 8 && above >= view.top + 8) top = above
  if (top + card.height > view.bottom - 8) {
    top = Math.max(view.top + 8, view.bottom - card.height - 8)
  }
  if (top < view.top + 8) top = view.top + 8
  return { top, left }
}
