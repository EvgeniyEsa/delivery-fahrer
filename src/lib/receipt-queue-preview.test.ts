import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { receiptDraftHref, receiptQueuePreview, receiptQueueShowsSkip } from "./receipt-queue-preview.ts"
import { forgetLocalFinanceZipUpload, readFinanceZipReceiptFile, storeFinanceZipUpload } from "./finance-zip-upload.ts"
import { rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { crc32 } from "node:zlib"

describe("receipt queue preview", () => {
  it("points the current and next receipt at the uploaded archive entry", () => {
    assert.equal(
      receiptDraftHref("11111111-1111-4111-8111-111111111111", "kasse/beleg.pdf"),
      "/finance/file?kind=receipt-draft&id=11111111-1111-4111-8111-111111111111&entry=kasse%2Fbeleg.pdf",
    )
    assert.equal(
      receiptDraftHref("11111111-1111-4111-8111-111111111111", "foto.jpg", true),
      "/finance/file?kind=receipt-draft&id=11111111-1111-4111-8111-111111111111&entry=foto.jpg&preview=1",
    )
  })

  it("names the receipt on screen and the one that opens after it", () => {
    const preview = receiptQueuePreview(
      [
        { entry: "januar/eins.pdf", fileName: "eins.pdf" },
        { entry: "januar/zwei.pdf", fileName: "zwei.pdf" },
        { entry: "januar/drei.jpg", fileName: "drei.jpg" },
      ],
      0,
    )
    assert.equal(preview.current?.fileName, "eins.pdf")
    assert.equal(preview.next?.fileName, "zwei.pdf")
    assert.equal(preview.last, false)

    const last = receiptQueuePreview(
      [
        { entry: "januar/eins.pdf", fileName: "eins.pdf" },
        { entry: "januar/zwei.pdf", fileName: "zwei.pdf" },
      ],
      1,
    )
    assert.equal(last.current?.fileName, "zwei.pdf")
    assert.equal(last.next, null)
    assert.equal(last.last, true)
  })

  it("shows the current receipt and the next one in the confirm queue", () => {
    const inbox = readFileSync(new URL("../components/receipt-inbox.tsx", import.meta.url), "utf8")
    const route = readFileSync(new URL("../app/(dashboard)/finance/file/route.ts", import.meta.url), "utf8")
    const actions = readFileSync(new URL("../app/(dashboard)/finance/actions.ts", import.meta.url), "utf8")
    assert.match(inbox, /data-receipt-queue-preview/)
    assert.match(inbox, /Этот чек/)
    assert.match(inbox, /Следующий/)
    assert.match(inbox, /receiptDraftHref|receiptQueuePreview/)
    assert.match(inbox, /FinancePreview/)
    assert.match(route, /receipt-draft/)
    assert.match(route, /readFinanceZipUpload|readFinanceZipReceiptFile/)
    assert.match(actions, /storeFinanceZipUpload/)
    assert.match(actions, /listFinanceZip/)
    assert.match(inbox, /Загружаю архив/)
    assert.match(inbox, /Распаковываю архив/)
  })

  it("shows a cross on the current preview when the receipt is already in the book", () => {
    assert.equal(receiptQueueShowsSkip(true, 0), true)
    assert.equal(receiptQueueShowsSkip(false, 1), true)
    assert.equal(receiptQueueShowsSkip(false, 0), false)
    assert.equal(receiptQueueShowsSkip(true, 1), true)
    const inbox = readFileSync(new URL("../components/receipt-inbox.tsx", import.meta.url), "utf8")
    assert.match(inbox, /data-receipt-skip-duplicate/)
    assert.match(inbox, /receiptQueueShowsSkip/)
    assert.match(inbox, /Пропустить этот чек|×|✕/)
    assert.match(inbox, /setIndex\(\(current\) => current \+ 1\)/)
  })

  it("opens one receipt from a stored archive", async () => {
    const pdf = new TextEncoder().encode("%PDF-1.4 receipt")
    const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46])
    const stored = await storeFinanceZipUpload("probe.zip", makeZip([
      { name: "eins.pdf", bytes: pdf },
      { name: "zwei.jpg", bytes: jpeg },
    ]))
    assert.equal(stored.ok, true)
    if (!stored.ok) return
    const first = await readFinanceZipReceiptFile(stored.id, "eins.pdf")
    const second = await readFinanceZipReceiptFile(stored.id, "zwei.jpg")
    assert.equal(first?.bytes[0], 0x25)
    assert.equal(second?.bytes[0], 0xff)
    assert.equal(await readFinanceZipReceiptFile(stored.id, "missing.pdf"), null)
  })

  it("opens a stored archive receipt after the local upload folder is gone", async () => {
    const pdf = new TextEncoder().encode("%PDF-1.4 receipt")
    const stored = await storeFinanceZipUpload("probe.zip", makeZip([{ name: "eins.pdf", bytes: pdf }]))
    assert.equal(stored.ok, true)
    if (!stored.ok) return
    await forgetLocalFinanceZipUpload(stored.id)
    const kept = await readFinanceZipReceiptFile(stored.id, "eins.pdf")
    assert.equal(kept?.bytes[0], 0x25)
    await forgetLocalFinanceZipUpload(stored.id)
    await rm(path.join(tmpdir(), "dm-finance-zip-keep", stored.id), { recursive: true, force: true })
    if (process.env.NEXT_PUBLIC_SUPABASE_URL && (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)) {
      const remote = await readFinanceZipReceiptFile(stored.id, "eins.pdf")
      assert.equal(remote?.bytes[0], 0x25)
    }
    const route = readFileSync(new URL("../app/(dashboard)/finance/file/route.ts", import.meta.url), "utf8")
    const upload = readFileSync(new URL("./finance-zip-upload.ts", import.meta.url), "utf8")
    assert.match(upload, /finance-zip\//)
    assert.match(upload, /writeStoredBytes|readStoredBytes/)
    assert.match(upload, /12 \* 60 \* 60 \* 1000/)
    assert.match(route, /PDF не открылся|renderPageAsImage/)
  })
})

function makeZip(files: Array<{ name: string; bytes: Uint8Array }>) {
  const locals: Uint8Array[] = []
  const centrals: Uint8Array[] = []
  let offset = 0
  for (const file of files) {
    const name = new TextEncoder().encode(file.name)
    const crc = crc32(file.bytes)
    const local = new Uint8Array(30 + name.length + file.bytes.length)
    const localView = new DataView(local.buffer)
    localView.setUint32(0, 0x04034b50, true)
    localView.setUint16(4, 20, true)
    localView.setUint32(14, crc, true)
    localView.setUint32(18, file.bytes.length, true)
    localView.setUint32(22, file.bytes.length, true)
    localView.setUint16(26, name.length, true)
    local.set(name, 30)
    local.set(file.bytes, 30 + name.length)
    const central = new Uint8Array(46 + name.length)
    const centralView = new DataView(central.buffer)
    centralView.setUint32(0, 0x02014b50, true)
    centralView.setUint16(4, 20, true)
    centralView.setUint16(6, 20, true)
    centralView.setUint32(16, crc, true)
    centralView.setUint32(20, file.bytes.length, true)
    centralView.setUint32(24, file.bytes.length, true)
    centralView.setUint16(28, name.length, true)
    centralView.setUint32(42, offset, true)
    central.set(name, 46)
    locals.push(local)
    centrals.push(central)
    offset += local.length
  }
  const centralSize = centrals.reduce((sum, part) => sum + part.length, 0)
  const end = new Uint8Array(22)
  const endView = new DataView(end.buffer)
  endView.setUint32(0, 0x06054b50, true)
  endView.setUint16(8, files.length, true)
  endView.setUint16(10, files.length, true)
  endView.setUint32(12, centralSize, true)
  endView.setUint32(16, offset, true)
  const out = new Uint8Array(offset + centralSize + end.length)
  let cursor = 0
  for (const part of [...locals, ...centrals, end]) {
    out.set(part, cursor)
    cursor += part.length
  }
  return out
}
