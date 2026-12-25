import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import sharp from "sharp"
import { createWorker } from "tesseract.js"

import { uprightReceiptImage } from "./receipt-image-orient.ts"

const reader = readFileSync(new URL("./printen-invoice-image.ts", import.meta.url), "utf8")

async function receiptPng(text: string) {
  const svg = Buffer.from(
    `<svg width="640" height="180" xmlns="http://www.w3.org/2000/svg">
      <rect width="100%" height="100%" fill="white"/>
      <text x="24" y="100" font-size="42" font-family="Arial, sans-serif" fill="black">${text}</text>
    </svg>`,
  )
  return sharp(svg).png().toBuffer()
}

async function readSideways(bytes: Uint8Array) {
  const worker = await createWorker("deu+eng", 1, { cachePath: "/tmp/tesseract" })
  try {
    const upright = await uprightReceiptImage(bytes)
    const result = await worker.recognize(upright, { rotateAuto: true })
    return result.data.text ?? ""
  } finally {
    await worker.terminate()
  }
}

describe("Finanzbericht receipt photo orientation", () => {
  it("turns the photo upright before OCR", () => {
    assert.match(reader, /uprightReceiptImage/)
    assert.match(reader, /rotateAuto:\s*true/)
    const uprightAt = reader.indexOf("uprightReceiptImage")
    const recognizeAt = reader.indexOf("recognize")
    assert.ok(uprightAt > 0)
    assert.ok(recognizeAt > uprightAt)
  })

  it("applies EXIF orientation so a sideways phone photo stands up", async () => {
    const upright = await receiptPng("Rechnung Summe 12,50")
    const sideways = await sharp(upright).rotate(270).jpeg().withMetadata({ orientation: 6 }).toBuffer()
    const before = await sharp(sideways).metadata()
    const turned = await uprightReceiptImage(sideways)
    const after = await sharp(turned).metadata()
    assert.equal(before.width, 180)
    assert.equal(before.height, 640)
    assert.equal(before.orientation, 6)
    assert.equal(after.width, 640)
    assert.equal(after.height, 180)
    assert.equal(after.orientation ?? 1, 1)
  })

  it("reads a photo that lies on its side", async () => {
    const upright = await receiptPng("Rechnung Summe 12,50")
    const sideways = await sharp(upright).rotate(270).jpeg().withMetadata({ orientation: 6 }).toBuffer()
    const text = await readSideways(sideways)
    assert.match(text, /Rechnung|Summe|12[,.]50/)
  })
})
