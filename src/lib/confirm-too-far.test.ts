import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { confirmPressAction, confirmTooFarRestore, DRIVER_STOP_MAP_RESTORE } from "./confirm-too-far.ts"
import { driverPhrase } from "./driver-phrases.ts"

const button = readFileSync(new URL("../components/confirm-stop-button.tsx", import.meta.url), "utf8")
const goods = readFileSync(new URL("../components/collected-goods.tsx", import.meta.url), "utf8")
const list = readFileSync(new URL("../components/driver-list.tsx", import.meta.url), "utf8")
const camera = readFileSync(new URL("../components/bakery-note-camera.tsx", import.meta.url), "utf8")
const tour = readFileSync(new URL("../components/tour-sync.tsx", import.meta.url), "utf8")
const home = readFileSync(new URL("../components/driver-cheer.tsx", import.meta.url), "utf8")
const mapGo = readFileSync(new URL("../components/map-go.tsx", import.meta.url), "utf8")
const routeMap = readFileSync(new URL("../components/route-map.tsx", import.meta.url), "utf8")
const stack = readFileSync(new URL("../components/driver-stop-stack.tsx", import.meta.url), "utf8")
const keep = readFileSync(new URL("../components/driver-keep.tsx", import.meta.url), "utf8")
const worker = readFileSync(new URL("../../public/driver-sw.js", import.meta.url), "utf8")
const legacyWorker = readFileSync(new URL("../../public/driver/sw.js", import.meta.url), "utf8")

describe("Bestätigen without the customer Go button", () => {
  it("confirms inside 40 meters and asks to come closer farther away", () => {
    assert.equal(confirmPressAction({ meters: 40, located: true }), "confirm")
    assert.equal(confirmPressAction({ meters: 12, located: true }), "confirm")
    assert.equal(confirmPressAction({ meters: 41, located: true }), "too-far")
    assert.equal(confirmPressAction({ meters: 2730, located: true }), "too-far")
    assert.equal(confirmPressAction({ meters: null, located: false }), "too-far")
  })

  it("opens the closer modal from Bestätigen and does not confirm while far", () => {
    assert.match(button, /confirmPressAction/)
    assert.match(button, /too-far/)
    assert.match(button, /role="dialog"/)
    assert.match(button, /goTooFar/)
    assert.match(button, /data-confirm-too-far/)
    assert.doesNotMatch(button, /disabled=\{!arrived\}/)
    assert.equal(driverPhrase("de", "goTooFar"), "Bestätigen geht erst näher als 40 m.")
    assert.equal(driverPhrase("ru", "goTooFar"), "Подтвердить можно, когда будете ближе 40 м.")
  })

  it("removes the customer Go button and keeps Bestätigen on the card", () => {
    const actions = goods.slice(goods.indexOf("export function CustomerStopActions"))
    assert.doesNotMatch(actions, /GoHoldButton/)
    assert.doesNotMatch(actions, /showCustomerGo/)
    assert.match(actions, /ConfirmStopButton/)
    assert.match(actions, /meters=\{meters\}/)
    assert.match(actions, /arrival=\{arrival\}/)
  })

  it("keeps the same Bestätigen rule after a skip, a reopen, a bakery photo, offline, and for B2B and B2C", () => {
    assert.equal(confirmPressAction({ meters: 39, located: true }), "confirm")
    assert.equal(confirmPressAction({ meters: 80, located: true }), "too-far")
    assert.match(goods, /watchPosition/)
    assert.match(list, /CustomerStopActions/)
    assert.match(list, /DriverCustomerGoods/)
    assert.match(list, /BakeryNoteCamera/)
    assert.match(camera, /invoice/)
    assert.match(tour, /offline/)
    assert.doesNotMatch(list, /b2b.*ConfirmStopButton|ConfirmStopButton.*b2b/i)
  })

  it("leaves the bakery map Go and the way home Go in place", () => {
    assert.match(mapGo, /data-go=""/)
    assert.match(home, /data-go=""/)
  })

  it("restores the open customer card and the route map after the closer modal closes", () => {
    assert.deepEqual(confirmTooFarRestore(true), { reopenCard: false, restoreMap: true })
    assert.deepEqual(confirmTooFarRestore(false), { reopenCard: true, restoreMap: true })
    assert.equal(DRIVER_STOP_MAP_RESTORE, "driver-stop-map-restore")
    assert.match(button, /restoreConfirmTooFarMap/)
    assert.match(button, /data-confirm-too-far-shield/)
    assert.match(button, /stopPropagation/)
    assert.match(routeMap, /DRIVER_STOP_MAP_RESTORE|driver-stop-map-restore/)
    assert.match(routeMap, /invalidateSize/)
    assert.match(stack, /driverStopMapShown/)
    assert.match(list, /DriverStopMap/)
  })

  it("restores the route map after the modal closes on a skip, a reopen, a bakery photo, offline, and for B2B and B2C", () => {
    assert.match(goods, /watchPosition/)
    assert.match(list, /CustomerStopActions/)
    assert.match(list, /DriverCustomerGoods/)
    assert.match(list, /BakeryNoteCamera/)
    assert.match(camera, /invoice/)
    assert.match(tour, /offline/)
    assert.doesNotMatch(list, /b2b.*DriverStopMap|DriverStopMap.*b2b/i)
    assert.match(button, /restoreConfirmTooFarMap\(stopId\)/)
    assert.match(routeMap, /DRIVER_STOP_MAP_RESTORE|driver-stop-map-restore/)
  })

  it("loads the restored route map with the new driver cache", () => {
    assert.match(keep, /driver-tour-v41/)
    assert.match(worker, /driver-tour-v41/)
    assert.match(legacyWorker, /driver-tour-v41/)
    assert.doesNotMatch(worker, /driver-tour-v38/)
  })
})
