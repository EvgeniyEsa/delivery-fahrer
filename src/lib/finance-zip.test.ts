import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { crc32, deflateRawSync } from "node:zlib"
import { describe, it } from "node:test"

import { FINANCE_ZIP_MAX_UNPACKED, unpackFinanceZip } from "./finance-zip.ts"

const pdf = new TextEncoder().encode("%PDF-1.4 receipt")
const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46])
const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00])
const csv = new TextEncoder().encode("Datum;Betrag\n01.12.2026;-12,50")
const text = new TextEncoder().encode("Kontoauszug")
const docx = new TextEncoder().encode("PK not a receipt")

describe("Finanzbericht ZIP upload", () => {
  it("unpacks receipt files in PDF, JPEG and PNG", () => {
    const zip = makeZip([
      { name: "kasse/beleg.pdf", bytes: pdf },
      { name: "foto.jpg", bytes: jpeg, deflate: true },
      { name: "scan.png", bytes: png },
    ])
    const unpacked = unpackFinanceZip(zip, "receipt")
    assert.equal(unpacked.ok, true)
    if (!unpacked.ok) return
    assert.deepEqual(
      unpacked.files.map((file) => file.name),
      ["kasse/beleg.pdf", "foto.jpg", "scan.png"],
    )
    assert.equal(new TextDecoder().decode(unpacked.files[0].bytes).startsWith("%PDF-"), true)
    assert.equal(unpacked.files[1].bytes[0], 0xff)
  })

  it("unpacks Auszug files in CSV, TXT and PDF", () => {
    const zip = makeZip([
      { name: "revolut.csv", bytes: csv },
      { name: "hinweis.txt", bytes: text },
      { name: "auszug.pdf", bytes: pdf },
    ])
    const unpacked = unpackFinanceZip(zip, "auszug")
    assert.equal(unpacked.ok, true)
    if (!unpacked.ok) return
    assert.deepEqual(
      unpacked.files.map((file) => file.name),
      ["revolut.csv", "hinweis.txt", "auszug.pdf"],
    )
  })

  it("rejects unsupported files inside the archive", () => {
    const receiptZip = makeZip([
      { name: "beleg.pdf", bytes: pdf },
      { name: "notiz.docx", bytes: docx },
    ])
    const auszugZip = makeZip([
      { name: "konto.csv", bytes: csv },
      { name: "foto.jpg", bytes: jpeg },
    ])
    const nested = makeZip([{ name: "innen.zip", bytes: makeZip([{ name: "beleg.pdf", bytes: pdf }]) }])
    assert.equal(unpackFinanceZip(receiptZip, "receipt").ok, false)
    assert.equal(unpackFinanceZip(auszugZip, "auszug").ok, false)
    assert.equal(unpackFinanceZip(nested, "receipt").ok, false)
    assert.match(unpackFinanceZip(receiptZip, "receipt").ok ? "" : unpackFinanceZip(receiptZip, "receipt").error, /PDF, JPEG или PNG/)
  })

  it("rejects an archive whose unpacked size is over the limit", () => {
    const big = new Uint8Array(8 * 1024 * 1024 + 1)
    big.set(pdf)
    const one = unpackFinanceZip(makeZip([{ name: "gross.pdf", bytes: big, deflate: true }]), "receipt")
    assert.equal(one.ok, false)
    if (one.ok) return
    assert.match(one.error, /8 МБ/)

    const part = new Uint8Array(7 * 1024 * 1024)
    part.set(pdf)
    const many = unpackFinanceZip(
      makeZip([
        { name: "a.pdf", bytes: part, deflate: true },
        { name: "b.pdf", bytes: part, deflate: true },
        { name: "c.pdf", bytes: part, deflate: true },
        { name: "d.pdf", bytes: part, deflate: true },
        { name: "e.pdf", bytes: part, deflate: true },
      ]),
      "receipt",
    )
    assert.equal(many.ok, false)
    if (many.ok) return
    assert.match(many.error, /лимит/)
    assert.equal(FINANCE_ZIP_MAX_UNPACKED, 32 * 1024 * 1024)
  })

  it("lets the receipt and Auszug forms choose a ZIP", () => {
    const receipts = readFileSync(new URL("../components/receipt-inbox.tsx", import.meta.url), "utf8")
    const auszug = readFileSync(new URL("../components/auszug-inbox.tsx", import.meta.url), "utf8")
    const actions = readFileSync(new URL("../app/(dashboard)/finance/actions.ts", import.meta.url), "utf8")
    assert.match(receipts, /\.zip/)
    assert.match(auszug, /\.zip/)
    assert.match(actions, /unpackFinanceZip/)
  })
})

function makeZip(files: Array<{ name: string; bytes: Uint8Array; deflate?: boolean }>) {
  const locals: Uint8Array[] = []
  const centrals: Uint8Array[] = []
  let offset = 0
  for (const file of files) {
    const name = new TextEncoder().encode(file.name)
    const payload = file.deflate ? deflateRawSync(file.bytes) : file.bytes
    const method = file.deflate ? 8 : 0
    const crc = crc32(file.bytes)
    const local = new Uint8Array(30 + name.length + payload.length)
    const localView = new DataView(local.buffer)
    localView.setUint32(0, 0x04034b50, true)
    localView.setUint16(4, 20, true)
    localView.setUint16(8, method, true)
    localView.setUint32(14, crc, true)
    localView.setUint32(18, payload.length, true)
    localView.setUint32(22, file.bytes.length, true)
    localView.setUint16(26, name.length, true)
    local.set(name, 30)
    local.set(payload, 30 + name.length)
    const central = new Uint8Array(46 + name.length)
    const centralView = new DataView(central.buffer)
    centralView.setUint32(0, 0x02014b50, true)
    centralView.setUint16(4, 20, true)
    centralView.setUint16(6, 20, true)
    centralView.setUint16(10, method, true)
    centralView.setUint32(16, crc, true)
    centralView.setUint32(20, payload.length, true)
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
