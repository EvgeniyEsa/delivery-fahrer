import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { fuelEuroFor, litersFor } from "./driver-pay-math.ts"
import { fillFromText, fuelPriceFromFill, fuelSpentEuro, lastFuelFill } from "./fuel-fill.ts"

describe("fuel cost from the last fill receipt", () => {
  it("reads liters and the fill cost from a gas station receipt", () => {
    const fill = fillFromText("Aral Tankstelle\nSuper E10\nMenge 35,20 l\nPreis/L 1,759\nBetrag 61,92 EUR")
    assert.equal(fill.liters, 35.2)
    assert.equal(fill.price, 1.759)
    assert.equal(fill.gross, 61.92)
  })

  it("takes the liter price from the fill cost when the receipt has liters and a total", () => {
    assert.equal(fuelPriceFromFill({ gross: 61.92, liters: 35.2, price: null }), 1.759)
    assert.equal(fuelPriceFromFill({ gross: 61.92, liters: null, price: null }), null)
    assert.equal(fuelPriceFromFill({ gross: null, liters: 35.2, price: 1.759 }), 1.759)
  })

  it("counts what the tour spent from the driven liters and the last fill price", () => {
    const liters = litersFor(80, 7.5)
    assert.equal(liters, 6)
    assert.equal(fuelSpentEuro(liters, { gross: 61.92, liters: 35.2, price: null }), 10.55)
    assert.equal(fuelEuroFor(liters, 1.759), 10.55)
  })

  it("uses the newest fuel receipt and ignores a later receipt of another kind", () => {
    const fill = lastFuelFill([
      { category: "fuel", date: "2026-12-10", savedAt: "2026-12-10T08:00:00.000Z", seller: "Aral", gross: 40, liters: 20, price: null },
      { category: "printen", date: "2026-12-20", savedAt: "2026-12-20T08:00:00.000Z", seller: "Kockartz", gross: 901, liters: null, price: null },
      { category: "fuel", date: "2026-12-18", savedAt: "2026-12-18T09:00:00.000Z", seller: "Shell", gross: 61.92, liters: 35.2, price: 1.759 },
    ])
    assert.equal(fill?.seller, "Shell")
    assert.equal(fill?.date, "2026-12-18")
    assert.equal(fuelPriceFromFill(fill!), 1.759)
  })

  it("does not invent a liter price from the fill total alone", () => {
    assert.equal(lastFuelFill([{ category: "fuel", date: "2026-12-18", seller: "Shell", gross: 61.92, liters: null, price: null }])?.gross, 61.92)
    assert.equal(fuelPriceFromFill({ gross: 61.92, liters: null, price: null }), null)
    assert.equal(fuelSpentEuro(6, { gross: 61.92, liters: null, price: null }), null)
  })
})
