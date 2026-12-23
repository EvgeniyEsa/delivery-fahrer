import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { collectBakeryStart, collectGoodsOpen, collectWarenHidden } from "./driver-collect-start.ts"

const collect = readFileSync(new URL("../components/driver-customer-goods.tsx", import.meta.url), "utf8")
const packing = readFileSync(new URL("../components/collected-goods.tsx", import.meta.url), "utf8")
const goods = readFileSync(new URL("../components/driver-stop-goods.tsx", import.meta.url), "utf8")
const details = readFileSync(new URL("../components/stable-details.tsx", import.meta.url), "utf8")
const list = readFileSync(new URL("../components/driver-list.tsx", import.meta.url), "utf8")
const stack = readFileSync(new URL("../components/driver-stop-stack.tsx", import.meta.url), "utf8")
const bakery = readFileSync(new URL("../components/bakery-note-camera.tsx", import.meta.url), "utf8")
const tour = readFileSync(new URL("../components/tour-sync.tsx", import.meta.url), "utf8")
const keep = readFileSync(new URL("../components/driver-keep.tsx", import.meta.url), "utf8")
const worker = readFileSync(new URL("../../public/driver-sw.js", import.meta.url), "utf8")
const legacyWorker = readFileSync(new URL("../../public/driver/sw.js", import.meta.url), "utf8")

describe("bakery packing starts on the first customer", () => {
  it("keeps customer cards and goods collapsed until packing starts", () => {
    assert.equal(collectGoodsOpen({ collecting: false, cardOpen: false }), false)
    assert.equal(collectGoodsOpen({ collecting: true, cardOpen: false }), false)
    assert.equal(collectWarenHidden({ collecting: false }), false)
    assert.doesNotMatch(collect, /card\.open = true/)
    assert.match(collect, /data-driver-collecting/)
  })

  it("scrolls to the first customer and opens that goods list without Waren", () => {
    assert.deepEqual(collectBakeryStart({ bakery: "Heidbüchel", firstCustomerId: "stop-1" }), {
      openId: "stop-1",
      openBakery: "",
      expandGoods: true,
      hideWaren: true,
      scroll: true,
      collapseOthers: true,
    })
    assert.equal(collectGoodsOpen({ collecting: true, cardOpen: true }), true)
    assert.equal(collectWarenHidden({ collecting: true }), true)
    assert.match(packing, /collectBakeryStart/)
    assert.match(packing, /openStop/)
    assert.match(packing, /revealStop/)
    assert.match(details, /scrollIntoView/)
    assert.match(goods, /hideToggle/)
    assert.match(collect, /hideToggle/)
  })

  it("opens the bakery pickup when that bakery has no remaining customer", () => {
    assert.deepEqual(collectBakeryStart({ bakery: "Moss", firstCustomerId: null }), {
      openId: "",
      openBakery: "Moss",
      expandGoods: false,
      hideWaren: true,
      scroll: true,
      collapseOthers: true,
    })
    assert.match(packing, /isBakery\(plan\.openBakery\)\) openPickup\(plan\.openBakery\)/)
  })

  it("starts packing from the bakery tap and still leaves Packen starten", () => {
    const start = packing.slice(packing.indexOf("export function PackingStart"))
    assert.match(start, /collected\.begin\(bakery\)|beginPacking/)
    assert.match(start, /startPacking/)
    assert.match(start, /Heidbüchel|BAKERIES/)
  })

  it("keeps the same collect start after a skip, a reopen, a bakery photo, offline, and for B2B and B2C", () => {
    assert.equal(collectBakeryStart({ bakery: "Kockartz", firstCustomerId: "b2b-1" }).openId, "b2b-1")
    assert.equal(collectBakeryStart({ bakery: "Heidbüchel", firstCustomerId: "b2c-1" }).expandGoods, true)
    assert.match(packing, /nextId/)
    assert.match(packing, /writePicks/)
    assert.match(list, /DriverCustomerGoods/)
    assert.match(list, /DriverCollectCards/)
    assert.match(list, /BakeryNoteCamera/)
    assert.match(bakery, /invoice/)
    assert.match(tour, /offline/)
    assert.match(stack, /onRoad/)
    assert.doesNotMatch(list, /b2b.*DriverCollectCards|DriverCollectCards.*b2b/i)
  })

  it("loads the collect start with the new driver cache", () => {
    assert.match(keep, /driver-tour-v41/)
    assert.match(worker, /driver-tour-v41/)
    assert.match(legacyWorker, /driver-tour-v41/)
    assert.doesNotMatch(worker, /driver-tour-v38/)
  })
})
