import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  clampMailScroll,
  readMailScroll,
  shouldRememberMailScroll,
  writeMailScroll,
} from "./mail-open-scroll.ts"

describe("office mail scroll around an opened letter", () => {
  it("saves the overlay and list positions from the moment the letter is opened", () => {
    const place = readMailScroll({ scrollTop: 812.4 }, { scrollTop: 40.6 }, 12)
    assert.deepEqual(place, { overlay: 812, list: 41 })
  })

  it("falls back to the window when the office overlay is missing", () => {
    const place = readMailScroll(null, null, 240)
    assert.deepEqual(place, { overlay: 240, list: 0 })
  })

  it("treats a negative or broken scroll as the top of the page", () => {
    assert.equal(clampMailScroll(-12), 0)
    assert.equal(clampMailScroll(Number.NaN), 0)
    assert.deepEqual(readMailScroll({ scrollTop: -4 }, { scrollTop: Number.POSITIVE_INFINITY }, -9), {
      overlay: 0,
      list: 0,
    })
  })

  it("puts the same overlay and list positions back after the letter is closed", () => {
    const overlay = { scrollTop: 1400 }
    const list = { scrollTop: 90 }
    writeMailScroll({ overlay: 812, list: 41 }, overlay, list)
    assert.equal(overlay.scrollTop, 812)
    assert.equal(list.scrollTop, 41)
  })

  it("restores the window when there is no overlay to scroll", () => {
    let windowTop = 0
    writeMailScroll({ overlay: 640, list: 0 }, null, null, (top) => {
      windowTop = top
    })
    assert.equal(windowTop, 640)
  })

  it("remembers the place only when no letter is open yet", () => {
    assert.equal(shouldRememberMailScroll(null), true)
    assert.equal(shouldRememberMailScroll("inbox:12"), false)
  })
})
