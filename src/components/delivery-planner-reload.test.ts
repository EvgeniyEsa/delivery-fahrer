import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

describe("route card reload", () => {
  it("keeps the open order when the next read fails", () => {
    const source = readFileSync(new URL("./delivery-planner.tsx", import.meta.url), "utf8")
    const failed = source.slice(source.indexOf("} catch {"), source.indexOf("void load()"))
    assert.equal(failed.includes("setCardLines({})"), false)
    assert.match(source, /!\(failed && lines\.length === 0\)/)
  })
})
