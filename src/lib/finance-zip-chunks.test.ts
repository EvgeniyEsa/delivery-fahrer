import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { FINANCE_ZIP_CHUNK, assembleFinanceZipChunks, financeZipChunkCount, financeZipNeedsChunks, sendFinanceZipChunks, splitFinanceZipChunks } from "./finance-zip-chunks.ts"

describe("Finanzbericht ZIP chunks", () => {
  it("splits a large archive into pieces that fit the upload limit", () => {
    const bytes = new Uint8Array(FINANCE_ZIP_CHUNK * 2 + 17)
    bytes[0] = 0x50
    bytes[1] = 0x4b
    const chunks = splitFinanceZipChunks(bytes)
    assert.equal(financeZipNeedsChunks({ name: "jahr.zip", size: 218 * 1024 * 1024 }), true)
    assert.equal(financeZipNeedsChunks({ name: "beleg.pdf", size: 218 * 1024 * 1024 }), false)
    assert.equal(financeZipNeedsChunks({ name: "klein.zip", size: 1024 }), false)
    assert.equal(financeZipChunkCount(218 * 1024 * 1024) > 1, true)
    assert.equal(chunks.length, 3)
    assert.equal(chunks[0].byteLength, FINANCE_ZIP_CHUNK)
    assert.equal(chunks[2].byteLength, 17)
    assert.deepEqual(assembleFinanceZipChunks(chunks), bytes)
  })

  it("rejects a broken chunk list", () => {
    assert.equal(assembleFinanceZipChunks([]), null)
    assert.equal(assembleFinanceZipChunks([new Uint8Array(), new Uint8Array([1])]), null)
  })

  it("reports how many archive pieces are already uploaded", async () => {
    const file = new File([new Uint8Array(FINANCE_ZIP_CHUNK + 8)], "jahr.zip")
    const seen: Array<[number, number]> = []
    const uploaded = await sendFinanceZipChunks(
      file,
      async () => ({ ok: true as const, id: "upload" }),
      async () => ({ ok: true as const }),
      (done, total) => seen.push([done, total]),
    )
    assert.equal(uploaded.ok, true)
    assert.deepEqual(seen[0], [0, 2])
    assert.deepEqual(seen.at(-1), [2, 2])
  })
})
