import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { carouselIndex } from "./finance-carousel.ts"

describe("Finanzbericht receipt carousel", () => {
  it("moves the center document and wraps at the ends", () => {
    assert.equal(carouselIndex(0, 3, 1), 1)
    assert.equal(carouselIndex(2, 3, 1), 0)
    assert.equal(carouselIndex(0, 3, -1), 2)
    assert.equal(carouselIndex(0, 0, 1), 0)
  })

  it("keeps every document in one row and highlights the center one", () => {
    const carousel = readFileSync(new URL("../components/receipt-carousel.tsx", import.meta.url), "utf8")
    const receipts = readFileSync(new URL("../components/receipt-inbox.tsx", import.meta.url), "utf8")
    assert.match(carousel, /data-receipt-carousel/)
    assert.match(carousel, /min-w-0/)
    assert.match(carousel, /max-w-full/)
    assert.match(carousel, /overflow-hidden/)
    assert.match(carousel, /data-carousel-row/)
    assert.match(carousel, /items\.map/)
    assert.match(carousel, /data-carousel-center/)
    assert.match(carousel, /data-carousel-side/)
    assert.match(carousel, /onPointerUp/)
    assert.match(carousel, /aria-label="Предыдущий документ"/)
    assert.match(carousel, /aria-label="Следующий документ"/)
    assert.equal(carousel.includes("carouselRows"), false)
    assert.match(receipts, /ReceiptCarousel/)
    assert.equal(receipts.includes("overflow-x-auto"), false)
    assert.match(receipts, /Удалить/)
    const auszug = readFileSync(new URL("../components/auszug-inbox.tsx", import.meta.url), "utf8")
    assert.match(auszug, /data-auszug-month/)
    assert.match(auszug, /FinancePreview/)
    assert.match(auszug, /size="small"/)
    assert.equal(auszug.includes("ReceiptCarousel"), false)
  })

  it("keeps every carousel card the same size and reserves the caption slot", () => {
    const carousel = readFileSync(new URL("../components/receipt-carousel.tsx", import.meta.url), "utf8")
    const receipts = readFileSync(new URL("../components/receipt-inbox.tsx", import.meta.url), "utf8")
    assert.match(carousel, /items-center/)
    assert.equal(carousel.includes("items-end"), false)
    assert.equal(carousel.includes("scale-110"), false)
    assert.equal(carousel.includes("scale-90"), false)
    assert.match(carousel, /data-carousel-card/)
    assert.match(carousel, /h-\[18\.5rem\]/)
    assert.match(carousel, /w-40/)
    assert.match(receipts, /data-carousel-caption/)
    assert.match(receipts, /h-24/)
    assert.match(receipts, /w-40/)
    assert.equal(receipts.indexOf("data-carousel-caption") < receipts.indexOf('place === "center"'), true)
  })
})
