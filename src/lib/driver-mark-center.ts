export const DRIVER_MARK_BOX = 64
export const DRIVER_MARK_BACK = 32
export const DRIVER_MARK_ANCHOR: [number, number] = [DRIVER_MARK_BOX / 2, DRIVER_MARK_BOX / 2]

export function driverMarkAnchor(
  rotation = 0,
  box = DRIVER_MARK_BOX,
  back = DRIVER_MARK_BACK,
): [number, number] {
  const turn = Number.isFinite(rotation) ? rotation : 0
  const size = Number.isFinite(box) && box > 0 ? box : DRIVER_MARK_BOX
  const shift = Number.isFinite(back) ? back : DRIVER_MARK_BACK
  const radians = (turn * Math.PI) / 180
  const center = size / 2
  const round = (value: number) => Math.round(value * 1000) / 1000
  return [round(center - shift * Math.sin(radians)), round(center - shift * Math.cos(radians))]
}

export function driverMarkCoversAhead(
  rotation: number,
  aheadPx: number,
  box = DRIVER_MARK_BOX,
  back = DRIVER_MARK_BACK,
) {
  const anchor = driverMarkAnchor(rotation, box, back)
  const radians = ((Number.isFinite(rotation) ? rotation : 0) * Math.PI) / 180
  const aheadX = -aheadPx * Math.sin(radians)
  const aheadY = -aheadPx * Math.cos(radians)
  const iconX = anchor[0] + aheadX
  const iconY = anchor[1] + aheadY
  const radius = box / 2
  return Math.hypot(iconX - box / 2, iconY - box / 2) <= radius
}

type Point = { latitude: number; longitude: number }

function finitePoint(point: Point | null) {
  if (!point) return null
  if (![point.latitude, point.longitude].every(Number.isFinite)) return null
  return point
}

function closestOnSegment(
  here: Point,
  start: [number, number],
  end: [number, number],
) {
  const latScale = Math.cos((here.latitude * Math.PI) / 180)
  const ax = start[1] * latScale
  const ay = start[0]
  const bx = end[1] * latScale
  const by = end[0]
  const px = here.longitude * latScale
  const py = here.latitude
  const dx = bx - ax
  const dy = by - ay
  const span = dx * dx + dy * dy
  const t = span <= 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / span))
  return {
    latitude: ay + dy * t,
    longitude: (ax + dx * t) / (latScale || 1),
    gap: (px - (ax + dx * t)) ** 2 + (py - (ay + dy * t)) ** 2,
  }
}

export function snapDriverToRoute(
  here: Point | null,
  path: Array<[number, number]>,
) {
  const point = finitePoint(here)
  if (!point) return null
  if (path.length < 2) return point
  let best: { latitude: number; longitude: number; gap: number } | null = null
  for (let index = 1; index < path.length; index += 1) {
    const start = path[index - 1]
    const end = path[index]
    if (!start || !end) continue
    if (![start[0], start[1], end[0], end[1]].every(Number.isFinite)) continue
    const candidate = closestOnSegment(point, start, end)
    if (!best || candidate.gap < best.gap) best = candidate
  }
  if (!best) return point
  return { latitude: best.latitude, longitude: best.longitude }
}
