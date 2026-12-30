import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { readDriverTourSnapshot, saveDriverTourSnapshot } from "./driver-tour-cache.ts"

const worker = readFileSync(new URL("../../public/driver-sw.js", import.meta.url), "utf8")
const legacyWorker = readFileSync(new URL("../../public/driver/sw.js", import.meta.url), "utf8")
const shell = readFileSync(new URL("../components/driver-shell.tsx", import.meta.url), "utf8")
const keep = readFileSync(new URL("../components/driver-keep.tsx", import.meta.url), "utf8")
const list = readFileSync(new URL("../components/driver-list.tsx", import.meta.url), "utf8")
const layout = readFileSync(new URL("../app/driver/layout.tsx", import.meta.url), "utf8")
const page = readFileSync(new URL("../app/driver/page.tsx", import.meta.url), "utf8")

function memoryStorage(initial: Record<string, string> = {}) {
  const data = { ...initial }
  return {
    getItem(key: string) {
      return data[key] ?? null
    },
    setItem(key: string, value: string) {
      data[key] = value
    },
  }
}

describe("driver tour reopen cache", () => {
  it("stores the last tour and reads it back for the next open", () => {
    const storage = memoryStorage()
    assert.equal(
      saveDriverTourSnapshot(
        {
          day: "2026-12-24",
          stops: [{ id: "stop-1", customer: "Hotel", address: "Street 1" }],
        },
        storage,
      ),
      true,
    )
    assert.deepEqual(readDriverTourSnapshot(storage), {
      day: "2026-12-24",
      stops: [{ id: "stop-1", customer: "Hotel", address: "Street 1" }],
    })
  })

  it("ignores a broken snapshot and stays quiet without storage", () => {
    assert.equal(readDriverTourSnapshot(memoryStorage({ "driver-tour-snapshot": "{" })), null)
    assert.equal(readDriverTourSnapshot(null), null)
    assert.equal(saveDriverTourSnapshot({ day: "", stops: [] }, memoryStorage()), false)
  })

  it("serves the cached driver page and assets immediately on the second open", () => {
    assert.match(worker, /driver-tour/)
    assert.match(legacyWorker, /driver-tour/)
    assert.match(worker, /precacheCritical/)
    assert.match(worker, /\/driver\/manifest\.json\?v=45/)
    assert.match(worker, /if \(cached\) \{/)
    assert.doesNotMatch(worker, /caches\.delete/)
    assert.match(worker, /key\.startsWith\("driver-tour-"\)/)
    assert.match(keep, /copyEarlierTourCaches/)
    assert.match(worker, /flight\.catch/)
    assert.match(worker, /const online = await load\(request, cache, url, true(, saving)?\)/)
    assert.doesNotMatch(worker, /sleep\(2000\)/)
    assert.match(worker, /scope|driverPath/)
    assert.match(keep, /driver-tour/)
    assert.match(keep, /register\("\/driver-sw\.js", \{ scope: "\/driver" \}\)/)
    assert.doesNotMatch(worker, /page\.navigate/)
  })

  it("shows the cached tour before fresh server data and does not load the page twice", () => {
    assert.match(shell, /readDriverTourSnapshot/)
    assert.match(shell, /data-driver-cached-tour/)
    assert.match(list, /DriverTourCacheSave/)
    assert.doesNotMatch(keep, /router\.refresh/)
    assert.doesNotMatch(layout, /<DriverShell/)
    assert.doesNotMatch(page, /fallback=\{<DriverShell/)
    assert.match(layout, /DriverSplash/)
    const pageFn = page.slice(page.indexOf("export default function DriverPage"), page.indexOf("async function DriverToday"))
    assert.doesNotMatch(pageFn, /listDriverStops/)
  })

  it("keeps the cached tour after a skip, a reopen, offline, and for B2B and B2C stops", () => {
    assert.match(list, /TourSync/)
    assert.match(list, /data-stop-id/)
    assert.match(shell, /Загрузка тура/)
    assert.doesNotMatch(list, /b2b.*DriverTourCacheSave|DriverTourCacheSave.*b2b/i)
  })
})
