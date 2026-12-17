import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { stopToOpen, type LegStop } from "./tour-leg.ts"

const bismarck = stop("bismarck", "", 50.74795, 6.102609)
const wolfgang = stop("wolfgang", "", 50.741721, 6.125841)
const sabine = stop("sabine-b2c", "", 50.765308, 6.227491)
const juergen = stop("juergen-b2b", "", 50.778302, 6.251465)
const kockartz = stop("pick:kockartz", "Kockartz", 50.776, 6.083)

const route: LegStop[] = [
  kockartz,
  { ...bismarck, done: true },
  wolfgang,
  sabine,
  juergen,
]

describe("stopToOpen", () => {
  it("keeps the admin next stop when GPS is on another client", () => {
    const opened = stopToOpen({
      stops: route,
      openId: wolfgang.id,
      here: { latitude: sabine.latitude!, longitude: sabine.longitude! },
    })
    assert.equal(opened, wolfgang.id)
  })

  it("keeps the admin next stop when GPS is on a bakery", () => {
    const opened = stopToOpen({
      stops: route,
      openId: wolfgang.id,
      here: { latitude: kockartz.latitude!, longitude: kockartz.longitude! },
    })
    assert.equal(opened, wolfgang.id)
  })

  it("opens the first unfinished stop in list order when nothing is open", () => {
    const opened = stopToOpen({
      stops: route,
      openId: null,
      here: { latitude: sabine.latitude!, longitude: sabine.longitude! },
    })
    assert.equal(opened, kockartz.id)
  })

  it("does not jump back to a skipped earlier client", () => {
    const opened = stopToOpen({
      stops: route.map((item) => (item.id === bismarck.id ? { ...item, done: false } : item)),
      openId: sabine.id,
      here: { latitude: bismarck.latitude!, longitude: bismarck.longitude! },
    })
    assert.equal(opened, sabine.id)
  })

  it("does not switch a B2B stop to a nearby B2C stop", () => {
    const opened = stopToOpen({
      stops: route,
      openId: juergen.id,
      here: { latitude: sabine.latitude!, longitude: sabine.longitude! },
    })
    assert.equal(opened, juergen.id)
  })

  it("leaves a delivered card and opens the next unfinished stop", () => {
    const opened = stopToOpen({
      stops: route.map((item) =>
        item.id === sabine.id || item.id === juergen.id ? item : { ...item, done: true },
      ),
      openId: wolfgang.id,
      here: { latitude: juergen.latitude!, longitude: juergen.longitude! },
    })
    assert.equal(opened, sabine.id)
  })

  it("leaves a delivered card after the phone wakes, even if that card was saved", () => {
    const opened = stopToOpen({
      stops: route.map((item) =>
        item.id === sabine.id || item.id === juergen.id ? item : { ...item, done: true },
      ),
      openId: wolfgang.id,
      here: null,
      hold: true,
    })
    assert.equal(opened, sabine.id)
  })

  it("opens nothing when every stop is already delivered", () => {
    const opened = stopToOpen({
      stops: route.map((item) => ({ ...item, done: true })),
      openId: juergen.id,
      here: { latitude: juergen.latitude!, longitude: juergen.longitude! },
    })
    assert.equal(opened, null)
  })

  it("stays on the saved card while offline even next to a bakery", () => {
    const opened = stopToOpen({
      stops: route,
      openId: wolfgang.id,
      here: { latitude: kockartz.latitude!, longitude: kockartz.longitude! },
      hold: true,
    })
    assert.equal(opened, wolfgang.id)
  })
})

function stop(id: string, pickup: LegStop["pickup"], latitude: number, longitude: number): LegStop {
  return { id, pickup, done: false, latitude, longitude }
}
