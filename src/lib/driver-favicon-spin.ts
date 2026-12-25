export const DRIVER_FAVICON_SIZE = 64
export const DRIVER_FAVICON_STEP = 18
export const DRIVER_FAVICON_TICK_MS = 90
export const DRIVER_FAVICON_REST = "/driver/mark-192.png?v=45"

export function nextFaviconAngle(angle: number, step = DRIVER_FAVICON_STEP) {
  const turn = Number.isFinite(angle) ? angle : 0
  const delta = Number.isFinite(step) ? step : DRIVER_FAVICON_STEP
  return (turn - delta + 360) % 360
}

export function faviconSpinFrames(count: number, start = 0) {
  const frames = [Number.isFinite(start) ? start : 0]
  const steps = Number.isFinite(count) && count > 0 ? Math.floor(count) : 0
  let angle = frames[0] ?? 0
  for (let index = 0; index < steps; index += 1) {
    angle = nextFaviconAngle(angle)
    frames.push(angle)
  }
  return frames
}

export function driverFaviconBusy(holds: number) {
  return Number.isFinite(holds) && holds > 0
}

type FaviconLink = {
  rel: string
  href: string
  type: string
}

let holds = 0
let timer: number | null = null
let angle = 0
let canvas: HTMLCanvasElement | null = null
let saved: FaviconLink[] | null = null

function iconLinks() {
  return [...document.querySelectorAll<HTMLLinkElement>("link[rel='icon'], link[rel='shortcut icon']")]
}

function ensureLink() {
  const existing = iconLinks()[0]
  if (existing) return existing
  const link = document.createElement("link")
  link.rel = "icon"
  document.head.appendChild(link)
  return link
}

function drawDrop(ctx: CanvasRenderingContext2D, size: number) {
  const cx = size / 2
  const top = size * 0.16
  const radius = size * 0.28
  const tip = size * 0.9
  ctx.beginPath()
  ctx.moveTo(cx, tip)
  ctx.bezierCurveTo(cx - radius * 1.15, size * 0.62, cx - radius, top + radius, cx - radius, top + radius)
  ctx.arc(cx, top + radius, radius, Math.PI, 0, false)
  ctx.bezierCurveTo(cx + radius, top + radius, cx + radius * 1.15, size * 0.62, cx, tip)
  ctx.closePath()
}

function drawHalo(ctx: CanvasRenderingContext2D, size: number) {
  const gradient = ctx.createRadialGradient(size / 2, size * 0.46, size * 0.08, size / 2, size * 0.46, size * 0.48)
  gradient.addColorStop(0, "#3a3d42")
  gradient.addColorStop(0.38, "#3a3d42")
  gradient.addColorStop(0.58, "rgb(58 61 66 / 62%)")
  gradient.addColorStop(0.78, "rgb(58 61 66 / 0%)")
  ctx.fillStyle = gradient
  ctx.beginPath()
  ctx.arc(size / 2, size * 0.46, size * 0.48, 0, Math.PI * 2)
  ctx.fill()
}

function drawInner(ctx: CanvasRenderingContext2D, size: number, turn: number) {
  const cx = size / 2
  const cy = size * 0.4
  const radius = size * 0.17
  ctx.save()
  ctx.translate(cx, cy)
  ctx.rotate((turn * Math.PI) / 180)
  ctx.beginPath()
  ctx.arc(0, 0, radius, 0, Math.PI * 2)
  ctx.fillStyle = "#fff7ed"
  ctx.fill()
  ctx.lineWidth = Math.max(1.5, size * 0.035)
  ctx.strokeStyle = "#ffffff"
  ctx.stroke()
  ctx.fillStyle = "#ea580c"
  ctx.beginPath()
  ctx.ellipse(0, size * 0.02, radius * 0.62, radius * 0.34, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = "#9a3412"
  ctx.beginPath()
  ctx.ellipse(-radius * 0.18, -radius * 0.08, radius * 0.16, radius * 0.1, -0.4, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

export function drawDriverFavicon(ctx: CanvasRenderingContext2D, size: number, turn: number) {
  ctx.clearRect(0, 0, size, size)
  ctx.fillStyle = "#3c3f46"
  ctx.fillRect(0, 0, size, size)
  drawHalo(ctx, size)
  drawDrop(ctx, size)
  ctx.fillStyle = "#f97316"
  ctx.fill()
  ctx.lineWidth = Math.max(2, size * 0.06)
  ctx.strokeStyle = "#ffffff"
  ctx.stroke()
  drawInner(ctx, size, turn)
}

function paint(turn: number) {
  if (!canvas) {
    canvas = document.createElement("canvas")
    canvas.width = DRIVER_FAVICON_SIZE
    canvas.height = DRIVER_FAVICON_SIZE
  }
  const ctx = canvas.getContext("2d")
  if (!ctx) return
  drawDriverFavicon(ctx, DRIVER_FAVICON_SIZE, turn)
  const href = canvas.toDataURL("image/png")
  const link = ensureLink()
  link.type = "image/png"
  link.href = href
}

function rememberIcons() {
  if (saved) return
  saved = iconLinks().map((link) => ({
    rel: link.rel,
    href: link.getAttribute("href") ?? link.href,
    type: link.type,
  }))
}

function restoreIcons() {
  angle = 0
  paint(0)
  saved = null
}

function tick() {
  angle = nextFaviconAngle(angle)
  paint(angle)
}

function startSpin() {
  if (typeof document === "undefined") return
  rememberIcons()
  if (timer != null) return
  paint(angle)
  timer = window.setInterval(tick, DRIVER_FAVICON_TICK_MS)
}

function stopSpin() {
  if (timer != null) {
    window.clearInterval(timer)
    timer = null
  }
  if (typeof document === "undefined") return
  restoreIcons()
}

type DriverFaviconBoot = {
  hold: () => void
  release: () => void
}

function faviconBoot() {
  if (typeof window === "undefined") return null
  const boot = (window as Window & { __driverFavicon?: DriverFaviconBoot }).__driverFavicon
  if (!boot || typeof boot.hold !== "function" || typeof boot.release !== "function") return null
  return boot
}

export function holdDriverFavicon() {
  const boot = faviconBoot()
  if (boot) {
    boot.hold()
    let released = false
    return () => {
      if (released) return
      released = true
      boot.release()
    }
  }
  holds += 1
  startSpin()
  let released = false
  return () => {
    if (released) return
    released = true
    holds = Math.max(0, holds - 1)
    if (!driverFaviconBusy(holds)) stopSpin()
  }
}

export function driverFaviconHolds() {
  return holds
}
