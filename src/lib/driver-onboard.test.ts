import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { driverPhrase } from "./driver-phrases.ts"

const list = readFileSync(new URL("../components/driver-list.tsx", import.meta.url), "utf8")
const hint = readFileSync(new URL("../components/driver-onboard.tsx", import.meta.url), "utf8")
const camera = readFileSync(new URL("../components/delivery-proof-camera.tsx", import.meta.url), "utf8")
const confirm = readFileSync(new URL("../components/confirm-stop-button.tsx", import.meta.url), "utf8")
const map = readFileSync(new URL("../components/route-map.tsx", import.meta.url), "utf8")

describe("driver first-run guidance", () => {
  it("explains the stop in short Russian", () => {
    assert.equal(driverPhrase("ru", "onboardTitle"), "Как доставить заказ")
    assert.equal(
      driverPhrase("ru", "onboardStop"),
      "Откройте карточку, проверьте товары, если нужно сфотографируйте место, затем подтвердите доставку.",
    )
    assert.equal(driverPhrase("ru", "onboardMorning"), "Сначала соберите товары. Списки уже открыты.")
    assert.equal(driverPhrase("ru", "photoPlace"), "Фото места")
    assert.equal(driverPhrase("ru", "goTooFar"), "Подтвердить можно, когда будете ближе 40 м.")
    assert.doesNotMatch(driverPhrase("ru", "goTooFar"), /Bestätigen/)
  })

  it("shows the first-run hint on the driver list and keeps confirm and map zoom unchanged", () => {
    assert.match(list, /DriverOnboard/)
    assert.match(hint, /data-driver-onboard/)
    assert.match(hint, /onboardStop/)
    assert.match(hint, /onboardMorning/)
    assert.match(hint, /driver-onboard/)
    assert.match(camera, /photoPlace/)
    assert.match(confirm, /data-confirm/)
    assert.match(map, /map\.touchZoom\.enable\(\)/)
    assert.doesNotMatch(map, /data-map-zoom/)
  })
})
