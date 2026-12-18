import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { splitBismarckLines } from "./bismarck-saturday.ts"

const saturday = [
  { name: "Brötchen", quantity: 32, article: "K55" },
  { name: "Kürbisknacker", quantity: 7, article: "K60" },
  { name: "Winzerbrötchen", quantity: 7, article: "K64" },
  { name: "Croissant Bretagne", quantity: 3, article: "K105" },
  { name: "Chococroissant", quantity: 3, article: "K106" },
  { name: "Graubrot Kasten 400g geschnitten", quantity: 1, article: "K17" },
]

describe("Bismarck portal order", () => {
  it("keeps the Saturday order whole instead of comparing it with Wednesday", () => {
    const wednesday = [
      { name: "Brötchen", quantity: 17, article: "K55" },
      { name: "Kürbisknacker", quantity: 3, article: "K60" },
      { name: "Winzerbrötchen", quantity: 3, article: "K64" },
      { name: "Croissant Bretagne", quantity: 1, article: "K105" },
      { name: "Chococroissant", quantity: 1, article: "K106" },
    ]
    const result = splitBismarckLines(
      "2026-12-19",
      saturday,
      [{ at: "2026-12-18T06:10:51.417Z", lines: saturday }],
      [{ day: "2026-12-16", lines: wednesday }],
    )
    assert.deepEqual(result.main, saturday)
    assert.deepEqual(result.additions, [])
  })

  it("keeps a later save on the same day as that day's order", () => {
    const later = saturday.map((line) =>
      line.name === "Brötchen" ? { ...line, quantity: 40 } : line,
    )
    const result = splitBismarckLines(
      "2026-12-19",
      later,
      [
        { at: "2026-12-18T06:10:51.417Z", lines: saturday },
        { at: "2026-12-18T15:00:00.000Z", lines: later },
      ],
      [],
    )
    assert.deepEqual(result.main, later)
    assert.deepEqual(result.additions, [])
  })

  it("keeps a weekday order whole", () => {
    const result = splitBismarckLines("2026-12-18", saturday, [], [])
    assert.deepEqual(result.main, saturday)
    assert.deepEqual(result.additions, [])
  })

  it("does not compare Bismarck with earlier days on the route or the bakery list", () => {
    const driver = readFileSync(new URL("./driver-stops.ts", import.meta.url), "utf8")
    const page = readFileSync(new URL("../app/(dashboard)/routes/page.tsx", import.meta.url), "utf8")
    assert.equal(driver.includes("splitBismarckLines"), false)
    assert.equal(driver.includes("function earlierOrders"), false)
    assert.equal(page.includes("splitBismarckLines"), false)
    assert.equal(page.includes("BISMARCK_SUBSCRIBER_ID"), false)
  })
})
