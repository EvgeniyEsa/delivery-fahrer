import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { rm } from "node:fs/promises"
import { describe, it } from "node:test"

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
