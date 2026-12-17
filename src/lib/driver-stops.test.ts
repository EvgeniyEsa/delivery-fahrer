import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { stripTypeScriptTypes } from "node:module"
import { describe, it } from "node:test"
import { Script } from "node:vm"

type Stop = { id: string; latitude: number | null; longitude: number | null }

function loadInsertKeptStops(): (ordered: Stop[], extra: Stop[]) => Stop[] {
  const source = readFileSync(new URL("./driver-stops.ts", import.meta.url), "utf8")
  const start = source.indexOf("function insertKeptStops(")
  const end = source.indexOf("\nfunction withBakeryInvoices(")
  if (start < 0 || end < start) throw new Error("insertKeptStops block not found")
  const js = stripTypeScriptTypes(source.slice(start, end))
  const script = new Script(`${js}\nmodule.exports = { insertKeptStops }`, {
    filename: "insert-kept-stops.js",
  })
  const module = { exports: {} as { insertKeptStops?: (ordered: Stop[], extra: Stop[]) => Stop[] } }
  script.runInNewContext({ module, exports: module.exports, Math, Number })
  if (!module.exports.insertKeptStops) throw new Error("insertKeptStops was not exported from the slice")
  return module.exports.insertKeptStops
}

const insertKeptStops = loadInsertKeptStops()

function stop(id: string, longitude: number | null, latitude: number | null = 50.8): Stop {
  return { id, latitude, longitude }
}

function ids(stops: Stop[]) {
  return Array.prototype.map.call(stops, (item: Stop) => item.id).join(",")
}

describe("insertKeptStops", () => {
  const ordered = [stop("A", 6.2), stop("B", 6.3), stop("C", 6.4)]

  it("inserts a new stop between the pair with the shortest hook", () => {
    assert.equal(ids(insertKeptStops(ordered, [stop("N", 6.25)])), "A,N,B,C")
    assert.equal(ids(insertKeptStops(ordered, [stop("M", 6.35)])), "A,B,M,C")
  })

  it("keeps a stop without coordinates at the end", () => {
    assert.equal(ids(insertKeptStops(ordered, [stop("N", 6.25), stop("U", null, null)])), "A,N,B,C,U")
  })

  it("appends a located stop only when the route has no pair to split", () => {
    assert.equal(
      ids(insertKeptStops([stop("A", 6.2)], [stop("N", 6.25), stop("U", null, null)])),
      "A,N,U",
    )
  })

  it("places a second new stop against the route that already includes the first", () => {
    assert.equal(ids(insertKeptStops(ordered, [stop("N", 6.25), stop("M", 6.35)])), "A,N,B,M,C")
  })
})
