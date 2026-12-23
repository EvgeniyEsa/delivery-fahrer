import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { osrmDrivingPath, osrmDrivingRoutes, shortestOsrmRoute } from "./osrm.ts"

const osrm = readFileSync(new URL("./osrm.ts", import.meta.url), "utf8")
const goods = readFileSync(new URL("../components/collected-goods.tsx", import.meta.url), "utf8")
const stopMap = readFileSync(new URL("../components/driver-stop-map.tsx", import.meta.url), "utf8")
const routeMap = readFileSync(new URL("../components/route-map.tsx", import.meta.url), "utf8")
const list = readFileSync(new URL("../components/driver-list.tsx", import.meta.url), "utf8")
const camera = readFileSync(new URL("../components/bakery-note-camera.tsx", import.meta.url), "utf8")
const tour = readFileSync(new URL("../components/tour-sync.tsx", import.meta.url), "utf8")

const longLine: Array<[number, number]> = [
  [6.1, 50.7],
  [6.12, 50.72],
]
const shortLine: Array<[number, number]> = [
  [6.1, 50.7],
  [6.105, 50.705],
  [6.11, 50.71],
]
const midLine: Array<[number, number]> = [
  [6.1, 50.7],
  [6.115, 50.715],
]

function routeBody(
  routes: Array<{ meters: number; seconds: number; line: Array<[number, number]> }>,
) {
  return {
    routes: routes.map((route) => ({
      distance: route.meters,
      duration: route.seconds,
      geometry: { coordinates: route.line },
    })),
  }
}

describe("OSRM always picks the shortest path", () => {
  it("asks for alternatives and keeps the smallest distance first", async () => {
    const calls: string[] = []
    const original = globalThis.fetch
    globalThis.fetch = (async (input) => {
      calls.push(String(input))
      return new Response(
        JSON.stringify(
          routeBody([
            { meters: 5900, seconds: 660, line: longLine },
            { meters: 4400, seconds: 540, line: shortLine },
            { meters: 5100, seconds: 600, line: midLine },
          ]),
        ),
        { status: 200, headers: { "content-type": "application/json" } },
      )
    }) as typeof fetch
    try {
      const routes = await osrmDrivingRoutes([
        [50.7, 6.1],
        [50.71, 6.11],
      ])
      assert.equal(calls.length, 1)
      assert.match(calls[0] ?? "", /overview=full/)
      assert.match(calls[0] ?? "", /alternatives=true/)
      assert.deepEqual(
        routes.map((route) => route.meters),
        [4400, 5100, 5900],
      )
      assert.equal(routes[0]?.seconds, 540)
      assert.equal(shortestOsrmRoute(routes)?.meters, 4400)
    } finally {
      globalThis.fetch = original
    }
  })

  it("draws the bakery and customer line along the shortest alternative", async () => {
    const original = globalThis.fetch
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify(
          routeBody([
            { meters: 5900, seconds: 660, line: longLine },
            { meters: 4400, seconds: 540, line: shortLine },
          ]),
        ),
        { status: 200, headers: { "content-type": "application/json" } },
      )) as typeof fetch
    try {
      const path = await osrmDrivingPath([
        [50.7, 6.1],
        [50.71, 6.11],
      ])
      assert.deepEqual(path, [
        [50.7, 6.1],
        [50.705, 6.105],
        [50.71, 6.11],
      ])
    } finally {
      globalThis.fetch = original
    }
  })

  it("keeps the shortest-path rule in the OSRM request", () => {
    assert.match(osrm, /Always choose the shortest path/)
    assert.match(osrm, /overview=full/)
    assert.match(osrm, /alternatives=true/)
    assert.match(osrm, /shortestOsrmRoute/)
    assert.match(osrm, /distance/)
    assert.doesNotMatch(osrm, /alternatives=3/)
    assert.match(goods, /osrmDrivingRoutes/)
    assert.match(goods, /rankRoutesByDistance/)
    assert.match(stopMap, /osrmDrivingRoutes/)
    assert.match(stopMap, /rankRoutesByDistance/)
    assert.match(routeMap, /osrmDrivingPath/)
  })

  it("returns no route when OSRM is offline or the answer is broken", async () => {
    const original = globalThis.fetch
    globalThis.fetch = (async () => {
      throw new Error("offline")
    }) as typeof fetch
    try {
      assert.deepEqual(
        await osrmDrivingRoutes([
          [50.7, 6.1],
          [50.71, 6.11],
        ]),
        [],
      )
    } finally {
      globalThis.fetch = original
    }

    globalThis.fetch = (async () => new Response("no", { status: 500 })) as typeof fetch
    try {
      assert.deepEqual(
        await osrmDrivingRoutes([
          [50.7, 6.1],
          [50.71, 6.11],
        ]),
        [],
      )
      assert.equal(
        await osrmDrivingPath([
          [50.7, 6.1],
          [50.71, 6.11],
        ]),
        null,
      )
    } finally {
      globalThis.fetch = original
    }
  })

  it("keeps the shortest path after a skipped stop, a reopen, a bakery photo, offline, and for B2B and B2C", () => {
    assert.match(list, /DriverStopMap/)
    assert.match(list, /CustomerStopActions/)
    assert.match(list, /BakeryNoteCamera/)
    assert.match(camera, /invoice/)
    assert.match(tour, /offline/)
    assert.match(goods, /osrmDrivingRoutes/)
    assert.doesNotMatch(list, /b2b.*osrmDrivingRoutes|osrmDrivingRoutes.*b2b/i)
    assert.equal(shortestOsrmRoute([]), null)
    assert.equal(
      shortestOsrmRoute([
        { meters: 5900, seconds: 660 },
        { meters: 4400, seconds: 540 },
      ])?.meters,
      4400,
    )
  })
})
