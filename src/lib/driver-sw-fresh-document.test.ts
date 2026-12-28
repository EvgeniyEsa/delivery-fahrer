import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

const worker = readFileSync(new URL("../../public/driver-sw.js", import.meta.url), "utf8")
const legacyWorker = readFileSync(new URL("../../public/driver/sw.js", import.meta.url), "utf8")
const boot = readFileSync(new URL("../../public/driver-favicon-boot.js", import.meta.url), "utf8")
const splash = readFileSync(new URL("../components/driver-splash.tsx", import.meta.url), "utf8")

describe("driver open after a deploy", () => {
  it("loads the live driver page from the network when the phone is online", () => {
    assert.match(worker, /async function safeDocument/)
    assert.match(worker, /navigator\.onLine === false/)
    assert.match(worker, /const online = await load\(request, cache, url, true(, saving)?\)/)
    assert.match(worker, /if \(online && online\.ok\) return navigationResponse\(online\)/)
    const documentFn = worker.slice(worker.indexOf("async function safeDocument"), worker.indexOf("async function safeAsset"))
    assert.doesNotMatch(documentFn, /flight\.catch/)
    assert.doesNotMatch(worker, /caches\.delete/)
    assert.match(legacyWorker, /const online = await load\(request, cache, url, true(, saving)?\)/)
  })

  it("keeps the saved tour page and assets for offline, a reopen, a skip, a bakery photo, and B2B and B2C", () => {
    assert.match(worker, /if \(cached\) return navigationResponse\(cached\)/)
    assert.match(worker, /cache\.match\(SHELL\)/)
    assert.match(worker, /if \(cached\) \{\s*flight\.catch\(\(\) => \{\}\)\s*return cached/)
    assert.match(worker, /driver-tour/)
    assert.match(worker, /\/_next\/static/)
    assert.doesNotMatch(worker, /page\.navigate/)
  })

  it("paints the gray driver ground before the white page can flash", () => {
    assert.match(boot, /#3c3f46/)
    assert.match(boot, /documentElement\.style\.backgroundColor/)
    assert.match(boot, /document\.body\.style\.backgroundColor/)
    assert.match(splash, /brotli-mark\.png/)
    assert.match(splash, /driver-splash-spin/)
    assert.doesNotMatch(splash, /brotli-loading\.gif/)
  })
})
