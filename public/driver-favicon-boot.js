(function () {
  if (typeof window === "undefined" || typeof document === "undefined") return
  if (window.__driverFavicon) return
  var path = location.pathname || ""
  if (path !== "/driver" && path.indexOf("/driver/") !== 0) return

  function paintDriverGround() {
    var gray = "#3c3f46"
    document.documentElement.style.backgroundColor = gray
    if (document.body) document.body.style.backgroundColor = gray
  }
  paintDriverGround()
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", paintDriverGround)
  }

  var SIZE = 64
  var SPLASH = 176
  var STEP = 18
  var TICK_MS = 90
  var holds = 0
  var timer = null
  var angle = 0
  var canvas = null

  function iconLinks() {
    return Array.prototype.slice.call(
      document.querySelectorAll("link[rel='icon'], link[rel='shortcut icon']"),
    )
  }

  function ensureLink() {
    var existing = iconLinks()[0]
    if (existing) return existing
    var link = document.createElement("link")
    link.rel = "icon"
    document.head.appendChild(link)
    return link
  }

  function drawDrop(ctx, size) {
    var cx = size / 2
    var top = size * 0.16
    var radius = size * 0.28
    var tip = size * 0.9
    ctx.beginPath()
    ctx.moveTo(cx, tip)
    ctx.bezierCurveTo(cx - radius * 1.15, size * 0.62, cx - radius, top + radius, cx - radius, top + radius)
    ctx.arc(cx, top + radius, radius, Math.PI, 0, false)
    ctx.bezierCurveTo(cx + radius, top + radius, cx + radius * 1.15, size * 0.62, cx, tip)
    ctx.closePath()
  }

  function drawHalo(ctx, size) {
    var gradient = ctx.createRadialGradient(size / 2, size * 0.46, size * 0.08, size / 2, size * 0.46, size * 0.48)
    gradient.addColorStop(0, "#3a3d42")
    gradient.addColorStop(0.38, "#3a3d42")
    gradient.addColorStop(0.58, "rgba(58, 61, 66, 0.62)")
    gradient.addColorStop(0.78, "rgba(58, 61, 66, 0)")
    ctx.fillStyle = gradient
    ctx.beginPath()
    ctx.arc(size / 2, size * 0.46, size * 0.48, 0, Math.PI * 2)
    ctx.fill()
  }

  function drawInner(ctx, size, turn) {
    var cx = size / 2
    var cy = size * 0.4
    var radius = size * 0.17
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

  function drawMark(ctx, size, turn) {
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

  function paintSplash(turn) {
    var splash = document.getElementById("driver-splash-mark")
    if (!splash || !splash.getContext) return
    var ctx = splash.getContext("2d")
    if (!ctx) return
    drawMark(ctx, SPLASH, turn)
  }

  function paint(turn) {
    if (!canvas) {
      canvas = document.createElement("canvas")
      canvas.width = SIZE
      canvas.height = SIZE
    }
    var ctx = canvas.getContext("2d")
    if (!ctx) return
    drawMark(ctx, SIZE, turn)
    var link = ensureLink()
    link.type = "image/png"
    link.href = canvas.toDataURL("image/png")
    paintSplash(turn)
  }

  function nextAngle(value) {
    return (value - STEP + 360) % 360
  }

  function tick() {
    angle = nextAngle(angle)
    paint(angle)
  }

  function start() {
    if (timer != null) {
      paint(angle)
      return
    }
    paint(angle)
    timer = window.setInterval(tick, TICK_MS)
  }

  function stop() {
    if (timer != null) {
      window.clearInterval(timer)
      timer = null
    }
    angle = 0
    paint(0)
  }

  function shellVisible() {
    return !!document.querySelector("[data-driver-shell]")
  }

  function tourUiVisible() {
    return !!(
      document.querySelector("[data-driver-stops]") ||
      document.querySelector("[data-driver-days]") ||
      document.querySelector("[data-driver-printen]")
    )
  }

  function cachesReady() {
    return !!(document.body && document.body.getAttribute("data-driver-caches") === "ready")
  }

  function mapWaiting() {
    var map = document.querySelector("[data-driver-stop-map]")
    return !!(map && map.getAttribute("data-map-tiles-ready") !== "true")
  }

  function loginScreen() {
    var path = location.pathname || ""
    return path === "/driver/login" || path.indexOf("/driver/login/") === 0
  }

  function loading() {
    if (loginScreen()) return false
    if (mapWaiting()) return true
    if (tourUiVisible()) return false
    return true
  }

  function sync() {
    if (loading()) start()
    else stop()
    var splash = document.querySelector("[data-driver-splash]")
    if (splash) splash.hidden = !loading()
  }

  window.__driverFavicon = {
    hold: function () {
      holds += 1
      start()
    },
    release: function () {
      holds = Math.max(0, holds - 1)
      sync()
    },
    sync: sync,
    loading: loading,
  }

  start()
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", sync)
  } else {
    sync()
  }
  if (typeof MutationObserver === "function") {
    var observer = new MutationObserver(sync)
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-driver-caches", "data-map-tiles-ready", "data-driver-shell"],
    })
  }
})()
