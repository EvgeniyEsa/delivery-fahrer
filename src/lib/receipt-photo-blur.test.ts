import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import sharp from "sharp"

import { RECEIPT_UNCLEAR_NOTE, receiptPhotoUnclear } from "./receipt-photo-blur.ts"

async function receiptPhoto() {
  const svg = Buffer.from(
    `<svg width="640" height="420" xmlns="http://www.w3.org/2000/svg">
      <rect width="100%" height="100%" fill="white"/>
      <text x="28" y="70" font-size="36" font-family="Arial, sans-serif" fill="black">HEM Tankstelle</text>
      <text x="28" y="140" font-size="32" font-family="Arial, sans-serif" fill="black">47,32 Liter</text>
      <text x="28" y="210" font-size="32" font-family="Arial, sans-serif" fill="black">TOTAL 69,99 EUR</text>
      <text x="28" y="280" font-size="28" font-family="Arial, sans-serif" fill="black">MwSt 19,00% 11,17 EUR</text>
      <text x="28" y="350" font-size="28" font-family="Arial, sans-serif" fill="black">NETTO 58,82 EUR</text>
    </svg>`,
  )
  return sharp(svg).jpeg({ quality: 90 }).toBuffer()
}

describe("Finanzbericht receipt photo blur", () => {
  it("warns when a receipt photo is blurred and the numbers are unclear", async () => {
    const sharpPhoto = await receiptPhoto()
    const blurred = await sharp(sharpPhoto).blur(8).jpeg({ quality: 70 }).toBuffer()
    const tiny = await sharp(sharpPhoto).resize(124, 480, { fit: "fill" }).jpeg({ quality: 40 }).toBuffer()
    assert.equal(await receiptPhotoUnclear(sharpPhoto), false)
    assert.equal(await receiptPhotoUnclear(blurred), true)
    assert.equal(await receiptPhotoUnclear(tiny), true)
    assert.equal(await receiptPhotoUnclear(sharpPhoto, 39), true)
    assert.equal(RECEIPT_UNCLEAR_NOTE, "Фото нечёткое. Цифры читаются неясно.")
  })

  it("does not treat a PDF receipt as a blurry photo", async () => {
    const pdf = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n")
    assert.equal(await receiptPhotoUnclear(pdf), false)
  })

  it("shows the unclear-photo warning on the receipt confirm form", () => {
    const inbox = readFileSync(new URL("../components/receipt-inbox.tsx", import.meta.url), "utf8")
    const actions = readFileSync(new URL("../app/(dashboard)/finance/actions.ts", import.meta.url), "utf8")
    assert.match(inbox, /RECEIPT_UNCLEAR_NOTE/)
    assert.match(inbox, /receipt-photo-blur-note/)
    assert.equal(inbox.includes("receipt-photo-blur\""), false)
    assert.match(inbox, /read\.unclear/)
    assert.match(actions, /receiptPhotoUnclear/)
    assert.match(actions, /unclear/)
  })
})
