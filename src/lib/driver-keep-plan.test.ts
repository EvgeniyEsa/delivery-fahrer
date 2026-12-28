import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"
import vm from "node:vm"

import { driverAssetToKeep, driverPagesToKeep } from "./driver-keep-plan.ts"

const origin = "https://order.test"
const base = {
  pathname: "/driver",
  search: "",
  navigationUrl: `${origin}/driver`,
  controlled: true,
  online: true,
  shellCached: true,
  pageCached: true,
}

describe("driver offline copy", () => {
  it("does not download the tour again when the worker already stored it", () => {
    assert.deepEqual(driverPagesToKeep(base), [])
    assert.deepEqual(driverPagesToKeep({ ...base, shellCached: false, pageCached: false }), [])
  })

  it("stores the open tour once on the first visit", () => {
    assert.deepEqual(driverPagesToKeep({ ...base, controlled: false, shellCached: false, pageCached: false }), ["/driver"])
    assert.deepEqual(driverPagesToKeep({ ...base, controlled: false, search: "?day=2026-12-29" }), ["/driver?day=2026-12-29"])
  })

  it("stores the tour after arriving from another page and skips offline", () => {
    assert.deepEqual(driverPagesToKeep({ ...base, navigationUrl: `${origin}/dashboard` }), ["/driver"])
    assert.deepEqual(driverPagesToKeep({ ...base, controlled: false, online: false }), [])
    assert.deepEqual(driverPagesToKeep({ ...base, pathname: "/driver/login", controlled: false }), [])
    assert.deepEqual(
      driverPagesToKeep({ ...base, pathname: "/driver/printen", controlled: false, shellCached: false, pageCached: false }),
      ["/driver/printen", "/driver"],
    )
  })

  it("keeps static files and ignores page data requests", () => {
    assert.equal(driverAssetToKeep(`${origin}/_next/static/a.js`, origin), "/_next/static/a.js")
    assert.equal(driverAssetToKeep(`${origin}/brand/brotli-mark.png`, origin), "/brand/brotli-mark.png")
    assert.equal(driverAssetToKeep(`${origin}/driver/icon-192.png?v=45`, origin), "/driver/icon-192.png?v=45")
    assert.equal(driverAssetToKeep(`${origin}/driver?day=2026-12-29&_rsc=abc`, origin), null)
    assert.equal(driverAssetToKeep(`${origin}/driver`, origin), null)
    assert.equal(driverAssetToKeep(`${origin}/driver/printen?day=2026-12-29`, origin), null)
    assert.equal(driverAssetToKeep("https://other.test/brand/x.png", origin), null)
    assert.equal(driverAssetToKeep("nope", origin), null)
  })
})

function worker(fetchImpl: (request: unknown) => Promise<Response>, online = true) {
  const listeners: Record<string, (event: unknown) => void> = {}
  const stored = new Map<string, string>()
  const key = (request: unknown) => new URL(typeof request === "string" ? request : (request as Request).url, origin).href
  const cache = {
    match: async (request: unknown) => (stored.has(key(request)) ? new Response(stored.get(key(request))) : undefined),
    put: async (request: unknown, response: Response) => {
      stored.set(key(request), await response.text())
    },
  }
  const self = {
    location: { origin },
    navigator: { onLine: online },
    addEventListener: (name: string, fn: (event: unknown) => void) => (listeners[name] = fn),
    skipWaiting: async () => {},
    clients: { claim: async () => {} },
  }
  vm.runInNewContext(readFileSync(new URL("../../public/driver-sw.js", import.meta.url), "utf8"), {
    self,
    caches: { open: async () => cache, keys: async () => ["driver-tour"] },
    fetch: fetchImpl,
    Response,
    Headers,
    URL,
  })
  function open(path: string) {
    const waits: Promise<unknown>[] = []
    let answer: Promise<Response> | undefined
    listeners.fetch!({
      request: { method: "GET", url: `${origin}${path}`, mode: "navigate", destination: "document" },
      waitUntil: (p: Promise<unknown>) => waits.push(p),
      respondWith: (p: Promise<Response>) => (answer = p),
    })
    return { answer: answer!, done: () => Promise.all(waits) }
  }
  async function install() {
    let wait: Promise<unknown> | undefined
    listeners.install!({ waitUntil: (p: Promise<unknown>) => (wait = p) })
    await wait
  }
  return { open, install, stored }
}

describe("driver service worker", () => {
  it("hands over the page before it has finished saving the copy", async () => {
    let close = () => {}
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode("shell"))
        close = () => controller.close()
      },
    })
    const response = new Response(body)
    Object.defineProperty(response, "type", { value: "basic" })
    Object.defineProperty(response, "url", { value: `${origin}/driver` })
    const sw = worker(async () => response)
    const visit = sw.open("/driver")
    const page = await visit.answer
    assert.equal(page.status, 200)
    assert.equal(sw.stored.size, 0)
    close()
    assert.equal(await page.text(), "shell")
    await visit.done()
    assert.equal(sw.stored.get(`${origin}/driver`), "shell")
  })

  it("serves the saved tour offline and after a failed request", async () => {
    const offline = worker(async () => { throw new Error("down") }, false)
    offline.stored.set(`${origin}/driver`, "saved")
    const visit = offline.open("/driver")
    assert.equal(await (await visit.answer).text(), "saved")
    await visit.done()
    const failing = worker(async () => { throw new Error("down") })
    failing.stored.set(`${origin}/driver`, "saved")
    const retry = failing.open("/driver")
    assert.equal(await (await retry.answer).text(), "saved")
    await retry.done()
  })

  it("does not build the tour page while installing", async () => {
    const asked: string[] = []
    const sw = worker(async (request) => {
      asked.push(String(request))
      return new Response("ok")
    })
    await sw.install()
    assert.equal(asked.includes("/driver"), false)
    assert.ok(asked.includes("/driver-favicon-boot.js"))
  })
})
