import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { holdDriverScreen, releaseDriverScreen } from "./driver-wake.ts"

describe("driver screen wake lock", () => {
  it("asks the phone to keep the screen on", async () => {
    let requested = ""
    const lock = {
      release: async () => {},
    }
    const held = await holdDriverScreen({
      wakeLock: {
        request: async (type) => {
          requested = type
          return lock
        },
      },
    })
    assert.equal(requested, "screen")
    assert.equal(held, lock)
  })

  it("does nothing when the browser has no wake lock", async () => {
    assert.equal(await holdDriverScreen({}), null)
    assert.equal(await holdDriverScreen({ wakeLock: undefined }), null)
  })

  it("does nothing when the wake lock request fails", async () => {
    const held = await holdDriverScreen({
      wakeLock: {
        request: async () => {
          throw new Error("denied")
        },
      },
    })
    assert.equal(held, null)
  })

  it("releases a held lock and ignores a missing one", async () => {
    let released = 0
    await releaseDriverScreen({
      release: async () => {
        released += 1
      },
    })
    await releaseDriverScreen(null)
    assert.equal(released, 1)
  })

  it("holds the screen from the driver page and asks again when the page returns", () => {
    const keep = readFileSync(new URL("../components/driver-keep.tsx", import.meta.url), "utf8")
    const layout = readFileSync(new URL("../app/driver/layout.tsx", import.meta.url), "utf8")
    assert.match(layout, /<DriverKeep/)
    assert.match(keep, /holdDriverScreen/)
    assert.match(keep, /releaseDriverScreen/)
    assert.match(keep, /visibilitychange/)
    const wake = readFileSync(new URL("./driver-wake.ts", import.meta.url), "utf8")
    assert.match(wake, /wakeLock\.request\("screen"\)/)
  })
})
