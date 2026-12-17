import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  postalTicketButtonVisible,
  postalTicketBytesOk,
  postalTicketName,
  postalTicketSrc,
} from "./postal-ticket.ts"

describe("postage ticket photo", () => {
  it("shows the button only for a mail shipment", () => {
    assert.equal(postalTicketButtonVisible(true), true)
    assert.equal(postalTicketButtonVisible(false), false)
  })

  it("names the photo by the delivery day and the order", () => {
    assert.equal(
      postalTicketName("2026-12-16", "8756183892235"),
      "2026-12-16/8756183892235.jpg",
    )
    assert.equal(
      postalTicketName("2026-12-16", "sub:abc-123"),
      "2026-12-16/sub-abc-123.jpg",
    )
  })

  it("rejects a day, an order id, or a photo that cannot be attached", () => {
    assert.equal(postalTicketName("16.12.2026", "8756183892235"), null)
    assert.equal(postalTicketName("2026-12-16", "../secret"), null)
    assert.equal(postalTicketName("2026-12-16", ""), null)
    assert.equal(postalTicketName("2026-12-16", "a/b"), null)
    assert.equal(postalTicketBytesOk(0), false)
    assert.equal(postalTicketBytesOk(1_500_001), false)
    assert.equal(postalTicketBytesOk(1), true)
    assert.equal(postalTicketSrc("2026-12-16", "../secret"), null)
  })

  it("keeps the saved photo address on the order id", () => {
    assert.equal(
      postalTicketSrc("2026-12-16", "sub:abc-123"),
      "/postal-ticket?day=2026-12-16&order=sub%3Aabc-123",
    )
  })
})
