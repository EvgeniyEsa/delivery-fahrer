import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { mkdir, rm, writeFile } from "node:fs/promises"
import { afterEach, beforeEach, describe, it } from "node:test"

import { localDataPath } from "./local-data-dir.ts"
import {
  deliveryProofClientKey,
  deliveryProofFile,
  deliveryProofSrc,
  listDeliveryProofs,
  readDeliveryProof,
  storeDeliveryProof,
} from "./delivery-proof.ts"

const camera = readFileSync(new URL("../components/delivery-proof-camera.tsx", import.meta.url), "utf8")
const list = readFileSync(new URL("../components/driver-list.tsx", import.meta.url), "utf8")
const confirm = readFileSync(new URL("../components/confirm-stop-button.tsx", import.meta.url), "utf8")
const actions = readFileSync(new URL("../app/driver/actions.ts", import.meta.url), "utf8")
const log = readFileSync(new URL("./delivery-log.ts", import.meta.url), "utf8")
const tour = readFileSync(new URL("./tour-device.ts", import.meta.url), "utf8")

const DAY = "2026-12-22"
const STOP = "sub:proof-test-client:2026-12-22"
const NEXT = "sub:proof-test-client:2026-12-23"
const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xd9, 1, 2, 3, 4])

describe("delivery proof photo", () => {
  it("keeps the photo on the client stop, not only on today's visit", () => {
    assert.equal(deliveryProofClientKey(STOP), "sub:proof-test-client")
    assert.equal(deliveryProofClientKey(NEXT), "sub:proof-test-client")
    assert.equal(deliveryProofClientKey("order-88"), "order-88")
    assert.equal(deliveryProofFile(STOP), "sub_proof-test-client.jpg")
    assert.equal(deliveryProofFile(NEXT), "sub_proof-test-client.jpg")
    assert.equal(deliveryProofSrc(STOP), `/delivery-proof?stop=${encodeURIComponent("sub:proof-test-client")}`)
    assert.equal(deliveryProofFile("../secret"), null)
    assert.equal(deliveryProofFile("sub:ok:2026-12-22/../x"), null)
    assert.equal(deliveryProofFile(""), null)
  })

  it("stores the photo with that stop and finds it again on the next visit", async () => {
    const saved = await storeDeliveryProof(DAY, STOP, JPEG)
    assert.equal(saved.ok, true)
    if (!saved.ok) return
    assert.equal(saved.clientKey, "sub:proof-test-client")
    const today = await listDeliveryProofs([STOP])
    const later = await listDeliveryProofs([NEXT])
    assert.equal(today[STOP]?.src, deliveryProofSrc(STOP))
    assert.equal(later[NEXT]?.src, deliveryProofSrc(NEXT))
    const bytes = await readDeliveryProof(NEXT)
    assert.deepEqual(bytes, JPEG)
    await rm(localDataPath("delivery-proofs"), { recursive: true, force: true })
  })

  it("keeps one saved photo and rejects an empty or huge picture", async () => {
    const first = await storeDeliveryProof(DAY, STOP, JPEG)
    const second = await storeDeliveryProof(DAY, STOP, Uint8Array.from([0xff, 0xd8, 9, 9]))
    assert.equal(first.ok, true)
    assert.equal(second.ok, true)
    const bytes = await readDeliveryProof(STOP)
    assert.deepEqual(bytes, Uint8Array.from([0xff, 0xd8, 9, 9]))
    assert.equal((await storeDeliveryProof(DAY, STOP, new Uint8Array())).ok, false)
    assert.equal((await storeDeliveryProof(DAY, STOP, new Uint8Array(1_500_001))).ok, false)
    assert.equal((await storeDeliveryProof("22.12.2026", STOP, JPEG)).ok, false)
    await rm(localDataPath("delivery-proofs"), { recursive: true, force: true })
  })

  it("shows the saved photo on the next visit and leaves retaking optional", () => {
    assert.match(camera, /data-delivery-proof/)
    assert.match(camera, /data-delivery-proof-photo/)
    assert.match(camera, /capture="environment"/)
    assert.match(camera, /accept="image\/\*"/)
    assert.match(camera, /saveDeliveryProof/)
    assert.match(camera, /delivery-proof-key/)
    assert.doesNotMatch(camera, /from "@\/lib\/delivery-proof"/)
    const keyFile = readFileSync(new URL("./delivery-proof-key.ts", import.meta.url), "utf8")
    assert.doesNotMatch(keyFile, /node:fs/)
    assert.match(camera, /savedSrc/)
    assert.doesNotMatch(camera, /saveStopDelivered/)
    assert.doesNotMatch(camera, /required/)
    assert.match(list, /DeliveryProofCamera/)
    assert.match(list, /proofs\[stop\.id\]/)
    assert.match(actions, /storeDeliveryProof/)
    assert.doesNotMatch(confirm, /delivery-proof|DeliveryProof|saveDeliveryProof/)
    assert.doesNotMatch(log, /delivery-proof|photo/)
    assert.match(tour, /delivery-proofs/)
  })
})

const original = globalThis.fetch
const dir = localDataPath("delivery-proofs")

function fakeStorage(names: string[], options: { listFails?: boolean; index?: object } = {}) {
  const calls: string[] = []
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    calls.push(url)
    if (url.endsWith("/storage/v1/bucket")) return new Response("{}", { status: 200 })
    if (url.includes("/object/list/")) {
      if (options.listFails) return new Response("no", { status: 500 })
      const body = JSON.parse(String(init?.body)) as { limit: number; offset: number }
      return Response.json(names.slice(body.offset, body.offset + body.limit).map((name) => ({ name })))
    }
    const name = url.split("/").pop() ?? ""
    if (name === "index.json") return options.index ? Response.json(options.index) : new Response("", { status: 404 })
    return names.includes(name) ? new Response(new Uint8Array([1])) : new Response("", { status: 404 })
  }) as typeof fetch
  return calls
}

describe("delivery proof list", () => {
  beforeEach(async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://storage.test"
    process.env.SUPABASE_SERVICE_ROLE_KEY = "key"
    await rm(dir, { recursive: true, force: true })
  })
  afterEach(async () => {
    globalThis.fetch = original
    delete process.env.NEXT_PUBLIC_SUPABASE_URL
    delete process.env.SUPABASE_SERVICE_ROLE_KEY
    delete process.env.DRIVER_PREVIEW
    await rm(dir, { recursive: true, force: true })
  })

  it("finds B2B, B2C and bakery photos with one listing and no image downloads", async () => {
    const calls = fakeStorage(["sub_hotel.jpg", "order-88.jpg", "pick_moss_2026-12-28.jpg", "index.json"], {
      index: { "sub:hotel": { day: "2026-12-20", takenAt: "t", file: "sub_hotel.jpg" } },
    })
    const stops = ["sub:hotel:2026-12-28", "order-88", "pick:moss:2026-12-28", "order-99", "../bad"]
    const found = await listDeliveryProofs(stops)
    assert.deepEqual(Object.keys(found), stops.slice(0, 3))
    assert.equal(found["sub:hotel:2026-12-28"]?.day, "2026-12-20")
    assert.equal(found["order-88"]?.day, "")
    assert.equal(calls.filter((url) => url.includes("/object/list/")).length, 1)
    assert.equal(calls.some((url) => url.endsWith(".jpg")), false)
  })

  it("does not show an indexed photo whose file is gone", async () => {
    fakeStorage(["index.json"], { index: { "order-1": { day: "2026-12-20", takenAt: "t", file: "order-1.jpg" } } })
    assert.deepEqual(await listDeliveryProofs(["order-1"]), {})
  })

  it("reads every page of a long listing", async () => {
    const names = Array.from({ length: 1000 }, (_, index) => `a${index}.jpg`).concat("order-7.jpg")
    fakeStorage(names)
    assert.ok((await listDeliveryProofs(["order-7"]))["order-7"])
  })

  it("falls back to checking files when the listing fails", async () => {
    fakeStorage(["order-5.jpg"], { listFails: true })
    assert.deepEqual(Object.keys(await listDeliveryProofs(["order-5", "order-6"])), ["order-5"])
  })

  it("sees preview photos and makes no request for an empty or invalid list", async () => {
    process.env.DRIVER_PREVIEW = "1"
    const calls = fakeStorage(["order-3-preview.jpg"])
    assert.deepEqual(await listDeliveryProofs([]), {})
    assert.deepEqual(await listDeliveryProofs([""]), {})
    assert.equal(calls.length, 0)
    assert.ok((await listDeliveryProofs(["order-3"]))["order-3"])
  })

  it("uses photos kept on this machine without listing storage", async () => {
    await mkdir(dir, { recursive: true })
    await writeFile(`${dir}/order-2.jpg`, new Uint8Array([1]))
    const calls = fakeStorage([])
    assert.ok((await listDeliveryProofs(["order-2"]))["order-2"])
    assert.equal(calls.some((url) => url.includes("/object/list/")), false)
  })
})
