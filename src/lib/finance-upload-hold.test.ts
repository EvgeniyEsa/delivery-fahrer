import assert from "node:assert/strict"
import { mkdtemp, readFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import {
  advanceFinanceUpload,
  dropFinanceUpload,
  financeUploadHoldFromRead,
  parseFinanceUploadBook,
  readFinanceUploadBook,
  rememberFinanceUpload,
  restoreFinanceUpload,
  writeFinanceUploadBook,
} from "./finance-upload-hold.ts"

const zipEntry = {
  entry: "Januar/one.pdf",
  fileName: "one.pdf",
  category: null,
  sure: false,
  seller: "",
  amount: null,
  date: null,
  invoiceNumber: "",
  broetliAmount: null,
  printenAmount: null,
  note: "",
  pending: true,
}

const receiptEntry = {
  ...zipEntry,
  entry: "o2.pdf",
  fileName: "o2.pdf",
  category: "other",
  sure: false,
  seller: "o2",
  amount: 39.6,
  date: "2026-01-02",
  pending: false,
}

describe("Finanzbericht upload hold", () => {
  it("keeps a ZIP list and a single receipt after the page is loaded again", async () => {
    const zip = financeUploadHoldFromRead({
      column: "lieferung",
      kind: "zip",
      name: "Januar.zip",
      storageId: "zip-1",
      entries: [zipEntry, { ...zipEntry, entry: "Januar/two.pdf", fileName: "two.pdf" }],
      skippedMatched: 3,
    })
    const receipt = financeUploadHoldFromRead({
      column: "printen",
      kind: "receipt",
      name: "rechnung.pdf",
      storageId: "file-1",
      entries: [receiptEntry],
    })
    const saved = rememberFinanceUpload(rememberFinanceUpload({}, zip), advanceFinanceUpload(receipt, 0))
    const reloaded = parseFinanceUploadBook(JSON.stringify(saved))
    const restoredZip = restoreFinanceUpload(reloaded, "lieferung")
    const restoredReceipt = restoreFinanceUpload(reloaded, "printen")
    assert.equal(restoredZip?.kind, "zip")
    assert.equal(restoredZip?.entries.length, 2)
    assert.equal(restoredZip?.skippedMatched, 3)
    assert.equal(restoredZip?.storageId, "zip-1")
    assert.equal(restoredReceipt?.kind, "receipt")
    assert.equal(restoredReceipt?.entries[0]?.seller, "o2")
    assert.equal(restoredReceipt?.entries[0]?.amount, 39.6)
    assert.equal(restoreFinanceUpload(reloaded, "garten"), null)

    const dir = await mkdtemp(path.join(tmpdir(), "dm-upload-hold-"))
    const previousUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
    const previousKey = process.env.SUPABASE_SERVICE_ROLE_KEY
    const previousAnon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    delete process.env.NEXT_PUBLIC_SUPABASE_URL
    delete process.env.SUPABASE_SERVICE_ROLE_KEY
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    try {
      assert.equal(await writeFinanceUploadBook(saved, dir), true)
      const fromDisk = await readFinanceUploadBook(dir)
      assert.equal(restoreFinanceUpload(fromDisk, "lieferung")?.name, "Januar.zip")
      assert.equal(restoreFinanceUpload(fromDisk, "printen")?.name, "rechnung.pdf")
      assert.match(await readFile(path.join(dir, "finance-upload-hold.json"), "utf8"), /Januar\.zip/)
    } finally {
      if (previousUrl) process.env.NEXT_PUBLIC_SUPABASE_URL = previousUrl
      if (previousKey) process.env.SUPABASE_SERVICE_ROLE_KEY = previousKey
      if (previousAnon) process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = previousAnon
    }
  })

  it("continues from the saved receipt and clears the column when the queue is done", () => {
    const hold = financeUploadHoldFromRead({
      column: "lieferung",
      kind: "zip",
      name: "Januar.zip",
      storageId: "zip-1",
      entries: [zipEntry, { ...zipEntry, entry: "Januar/two.pdf", fileName: "two.pdf" }],
    })
    const next = advanceFinanceUpload(hold, 1)
    assert.equal(next.index, 1)
    assert.equal(restoreFinanceUpload({ lieferung: next }, "lieferung")?.entries[1]?.fileName, "two.pdf")
    const done = advanceFinanceUpload(next, 2)
    assert.equal(restoreFinanceUpload({ lieferung: done }, "lieferung"), null)
    assert.equal(restoreFinanceUpload(dropFinanceUpload({ lieferung: next }, "lieferung"), "lieferung"), null)
  })

  it("puts the held upload between the Auszug window and the receipt window", () => {
    const page = readFileSync(new URL("../app/(dashboard)/finance/page.tsx", import.meta.url), "utf8")
    const panel = readFileSync(new URL("../components/finance-upload-hold.tsx", import.meta.url), "utf8")
    const lieferung = page.slice(page.indexOf('column="lieferung"'), page.indexOf('column="garten"'))
    const auszugAt = lieferung.indexOf('data-finance-slot="auszug"')
    const holdAt = lieferung.indexOf('data-finance-slot="upload-hold"')
    const receiptsAt = lieferung.indexOf('data-finance-slot="receipts"')
    assert.equal(auszugAt > 0 && holdAt > auszugAt && receiptsAt > holdAt, true)
    assert.equal((page.match(/data-finance-slot="upload-hold"/g) || []).length, 3)
    assert.match(panel, /data-finance-upload-hold/)
    assert.match(panel, /data-finance-upload-hold-date/)
    assert.match(panel, /flex-wrap/)
    assert.match(panel, /ReceiptQueue/)
  })
})
