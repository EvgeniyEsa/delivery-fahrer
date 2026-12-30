import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { stopBakeriesPacked, stopReadyForGo } from "./bakery-pickup.ts"
import { localTimeStampAction } from "./delivery-stamp.ts"
import {
  CANNOT_APPROACH_REASON,
  DELIVERY_REASON_CHOICES,
  isDeliveryReason,
  parseDeliveryReasons,
} from "./delivery-reasons-parse.ts"
import { buttonAfterCollection, customerStopButton } from "./driver-action.ts"
import { GO_HOLD_MS, goPressAction, manualDeliveryRow, reasonDialogConfirm } from "./go-hold.ts"

const esser = "Heidbüchel|H1|Brötchen|main|0"
const stale = "Heidbüchel|H0|Brötchen|main|0"

describe("packed bakery leaves the collect phase", () => {
  it("shows Go when the bakery is packed and the item keys no longer match", () => {
    const ready = stopReadyForGo(["Heidbüchel"], ["Heidbüchel"], [esser], [stale])
    assert.equal(ready, true)
    assert.equal(
      customerStopButton({ driving: false, collected: ready, photographed: false, meters: 80 }),
      "go",
    )
  })

  it("shows Confirm at the door for a B2C stop and Go for a B2B stop that is still far", () => {
    const ready = stopBakeriesPacked(["Heidbüchel"], ["Heidbüchel"])
    assert.equal(
      customerStopButton({ driving: true, collected: ready, photographed: false, meters: 10 }),
      "confirm",
    )
    assert.equal(
      customerStopButton({ driving: true, collected: ready, photographed: true, meters: 41 }),
      "go",
    )
  })

  it("stays on collect when the bakery is not packed, including a missed stop", () => {
    assert.equal(stopReadyForGo(["Heidbüchel"], [], [esser], [esser]), false)
    assert.equal(stopReadyForGo(["Heidbüchel", "Kockartz"], ["Heidbüchel"], [esser], []), false)
    assert.equal(
      customerStopButton({ driving: false, collected: false, photographed: true, meters: null }),
      "collect",
    )
  })

  it("keeps the customer card wired to the packed-bakery rule", () => {
    const goods = readFileSync(new URL("../components/collected-goods.tsx", import.meta.url), "utf8")
    assert.match(goods, /stopReadyForGo\(/)
  })
})

describe("delivery time is not painted twice", () => {
  it("adds a local time only while the row has no official deliveredAt", () => {
    assert.equal(localTimeStampAction({ official: false, local: false }), "add")
    assert.equal(localTimeStampAction({ official: false, local: true }), "leave")
  })

  it("drops the local stamp when the row already shows deliveredAt, including a reopen", () => {
    assert.equal(localTimeStampAction({ official: true, local: true }), "drop-local")
    assert.equal(localTimeStampAction({ official: true, local: false }), "drop-local")
  })

  it("marks the rendered delivery time so the painter can see it", () => {
    const list = readFileSync(new URL("../components/driver-list.tsx", import.meta.url), "utf8")
    const button = readFileSync(new URL("../components/confirm-stop-button.tsx", import.meta.url), "utf8")
    assert.match(list, /DeliveredTime/)
    assert.match(button, /data-delivered-time/)
    assert.match(button, /localTimeStampAction\(/)
  })
})

describe("three-second hold on Go opens a reason dialog", () => {
  it("opens the map on a short press and the reason dialog only after three seconds", () => {
    assert.equal(GO_HOLD_MS, 3000)
    assert.equal(goPressAction({ heldMs: 0, moved: false }), "open-map")
    assert.equal(goPressAction({ heldMs: 2999, moved: false }), "open-map")
    assert.equal(goPressAction({ heldMs: 3000, moved: false }), "open-reason")
    assert.equal(goPressAction({ heldMs: 4000, moved: false }), "open-reason")
  })

  it("ignores a hold that slides away, offline or not", () => {
    assert.equal(goPressAction({ heldMs: 3000, moved: true }), "ignore")
    assert.equal(goPressAction({ heldMs: 500, moved: true }), "ignore")
  })

  it("lists the delivery reasons the dialog must show", () => {
    assert.equal(CANNOT_APPROACH_REASON, "невозможно подъехать ближе")
    assert.deepEqual([...DELIVERY_REASON_CHOICES], [
      "невозможно подъехать ближе",
      "клиент отсутствует",
      "нет доступа к адресу",
      "другое",
    ])
    assert.equal(isDeliveryReason(CANNOT_APPROACH_REASON), true)
    assert.equal(isDeliveryReason("клиент отсутствует"), true)
    assert.equal(isDeliveryReason("  другое  "), true)
    assert.equal(isDeliveryReason(""), false)
    assert.equal(isDeliveryReason("выдуманная причина"), false)
    const reasons = readFileSync(new URL("./delivery-reasons.ts", import.meta.url), "utf8")
    assert.match(reasons, /DELIVERY_REASON_CHOICES/)
    assert.match(reasons, /delivery-reasons-parse/)
  })

  it("saves only after a listed reason is chosen and confirmed", () => {
    assert.equal(reasonDialogConfirm(""), "")
    assert.equal(reasonDialogConfirm("выдуманная причина"), "")
    assert.equal(reasonDialogConfirm(CANNOT_APPROACH_REASON), CANNOT_APPROACH_REASON)
    assert.equal(reasonDialogConfirm("клиент отсутствует"), "клиент отсутствует")
    assert.equal(reasonDialogConfirm("другое"), "другое")
  })

  it("stores the chosen reason for a B2C shop order and a B2B subscription", () => {
    assert.deepEqual(
      manualDeliveryRow({ at: "2026-12-19T05:40:00.000Z", shopify: true, reason: CANNOT_APPROACH_REASON }),
      { at: "2026-12-19T05:40:00.000Z", shopify: true, reason: CANNOT_APPROACH_REASON },
    )
    assert.deepEqual(
      manualDeliveryRow({ at: "2026-12-19T05:40:00.000Z", shopify: false, reason: "клиент отсутствует" }),
      { at: "2026-12-19T05:40:00.000Z", shopify: false, reason: "клиент отсутствует" },
    )
    assert.deepEqual(
      manualDeliveryRow({ at: "2026-12-19T05:40:00.000Z", shopify: false, reason: "нет доступа к адресу" }),
      { at: "2026-12-19T05:40:00.000Z", shopify: false, reason: "нет доступа к адресу" },
    )
  })

  it("does not invent a reason for an ordinary confirmation or an unknown note", () => {
    assert.deepEqual(manualDeliveryRow({ at: "2026-12-19T05:40:00.000Z", shopify: false }), {
      at: "2026-12-19T05:40:00.000Z",
      shopify: false,
    })
    assert.deepEqual(manualDeliveryRow({ at: "2026-12-19T05:40:00.000Z", shopify: false, reason: "мимо" }), {
      at: "2026-12-19T05:40:00.000Z",
      shopify: false,
    })
  })

  it("keeps a saved reason for an offline retry and drops empty notes", () => {
    assert.deepEqual(
      parseDeliveryReasons({
        "sub:esser:2026-12-19": CANNOT_APPROACH_REASON,
        "shop:b2c:2026-12-19": "клиент отсутствует",
        blank: "",
        bad: 1,
      }),
      {
        "sub:esser:2026-12-19": CANNOT_APPROACH_REASON,
        "shop:b2c:2026-12-19": "клиент отсутствует",
      },
    )
    assert.deepEqual(parseDeliveryReasons(null), {})
    const sync = readFileSync(new URL("../components/tour-sync.tsx", import.meta.url), "utf8")
    assert.match(sync, /row\.reason \?\? ""/)
    assert.match(sync, /navigator\.onLine === false/)
    const button = readFileSync(new URL("../components/confirm-stop-button.tsx", import.meta.url), "utf8")
    assert.match(button, /rememberDelivery\(/)
    assert.match(button, /saveStopDelivered\(/)
  })

  it("keeps a missed stop on collect, a bakery stop on the photo, and a reopened delivered stop without Go", () => {
    assert.equal(
      customerStopButton({ driving: false, collected: false, photographed: true, meters: null }),
      "collect",
    )
    assert.equal(
      buttonAfterCollection({ driving: false, collected: true, photographed: false }),
      "collect",
    )
    const list = readFileSync(new URL("../components/driver-list.tsx", import.meta.url), "utf8")
    assert.match(list, /delivered \|\| own \|\| \(isPickup\(stop\) && stop\.bakery\) \? null/)
    assert.match(list, /CustomerStopActions/)
  })

  it("opens the reason dialog from the hold and does not save before confirm", () => {
    const button = readFileSync(new URL("../components/confirm-stop-button.tsx", import.meta.url), "utf8")
    assert.match(button, /goPressAction\(/)
    assert.match(button, /GO_HOLD_MS/)
    assert.match(button, /DELIVERY_REASON_CHOICES/)
    assert.match(button, /reasonDialogConfirm\(/)
    assert.match(button, /role="dialog"/)
    assert.match(button, /data-go-reason/)
    assert.doesNotMatch(button, /reason: CANNOT_APPROACH_REASON/)
    const hold = button.slice(button.indexOf("function startHold"), button.indexOf("const move"))
    assert.match(hold, /setReasonOpen\(true\)/)
    assert.doesNotMatch(hold, /deliverStopFromCard\(/)
    assert.match(button, /onConfirm=\{\(reason\) => \{/)
    assert.match(button, /deliverStopFromCard\(/)
  })

  it("uses a button, blocks the browser menu, and keeps the map available from the radius window", () => {
    const source = readFileSync(new URL("../components/confirm-stop-button.tsx", import.meta.url), "utf8")
    const start = source.indexOf("export function GoHoldButton")
    const end = source.indexOf("function reasonLabel")
    const go = source.slice(start, end)
    assert.match(go, /<button/)
    assert.match(go, /type="button"/)
    assert.doesNotMatch(go, /<a[\s>]/)
    assert.doesNotMatch(go, /href=/)
    assert.match(go, /onContextMenu=\{\(event\) => event\.preventDefault\(\)\}/)
    assert.match(go, /WebkitTouchCallout: "none"/)
    assert.match(go, /touchAction: "manipulation"/)
    assert.match(go, /openMaps\(destination\)/)
    assert.match(go, /if \(blocked\.current\) return/)
    assert.doesNotMatch(go, /disabled=/)
    assert.equal(goPressAction({ heldMs: 200, moved: false }), "open-map")
  })

  it("keeps Go available at any distance and enables Bestätigen only inside 40 meters", () => {
    const button = readFileSync(new URL("../components/confirm-stop-button.tsx", import.meta.url), "utf8")
    const goods = readFileSync(new URL("../components/collected-goods.tsx", import.meta.url), "utf8")
    assert.doesNotMatch(button, /GoRadiusDialog/)
    assert.doesNotMatch(button, /type="range"/)
    assert.doesNotMatch(goods, /readStopRadius\(/)
    assert.match(goods, /data-stop-distance/)
    assert.match(goods, /watchPosition/)
    assert.doesNotMatch(goods, /GoHoldButton/)
    assert.match(goods, /ConfirmStopButton/)
    assert.match(goods, /arrived=\{arrived\}/)
    assert.doesNotMatch(goods, /\{arrived \?/)
    assert.match(button, /confirmPressAction/)
    assert.match(button, /data-confirm-too-far/)
    assert.match(button, /openMaps\(destination\)/)
    assert.match(button, /bg-green-600/)
    assert.doesNotMatch(goods, /if \(locationBlocked\) return 0/)
  })

  it("keeps every driver Go control a button, including the bakery map and the way home", () => {
    const map = readFileSync(new URL("../components/map-go.tsx", import.meta.url), "utf8")
    const home = readFileSync(new URL("../components/driver-cheer.tsx", import.meta.url), "utf8")
    const worker = readFileSync(new URL("../../public/driver-sw.js", import.meta.url), "utf8")
    assert.match(map, /<button/)
    assert.doesNotMatch(map, /<a[\s>]/)
    assert.match(map, /onContextMenu=\{\(event\) => event\.preventDefault\(\)\}/)
    assert.match(map, /openMaps\(destination\)/)
    assert.match(home, /data-go=""/)
    assert.doesNotMatch(home, /<a[\s\S]*data-go=""/)
    assert.match(worker, /driver-tour/)
    assert.match(worker, /if \(cached\) \{/)
    assert.match(worker, /const online = await load\(request, cache, url, true(, saving)?\)/)
  })
})
