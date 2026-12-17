import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  AMAZON_FORWARD_MS,
  AMAZON_FORWARD_TO,
  AMAZON_FORWARDED_FLAG,
  amazonForwardLetter,
  hasForwardedFlag,
  isAmazonSender,
  pendingAmazonUids,
} from "./amazon-forward.ts"

function fetchItem(uid: string, flags: string, header: string): string {
  return `* ${uid} FETCH (UID ${uid} FLAGS (${flags}) BODY[HEADER.FIELDS (FROM SUBJECT DATE)] {${header.length}}\n${header})\n`
}

describe("amazon forward", () => {
  it("recognises Amazon senders and leaves other mail alone", () => {
    assert.equal(isAmazonSender("Seller Notification <seller-notification@amazon.de>"), true)
    assert.equal(isAmazonSender("seller-notification@amazon.com"), true)
    assert.equal(isAmazonSender("Amazon <auto-communication@amazon.co.uk>"), true)
    assert.equal(isAmazonSender("notice <mail@eu-west-1.amazonses.com>"), true)
    assert.equal(isAmazonSender("Evgeniy Esaulko <esaulkoevgeniy@gmail.com>"), false)
    assert.equal(isAmazonSender("postmaster@broetli.com"), false)
    assert.equal(isAmazonSender("shop@notamazon.de"), false)
    assert.equal(isAmazonSender("shop@evilamazon.de"), false)
    assert.equal(isAmazonSender(""), false)
  })

  it("keeps the personal address and the forwarded mark", () => {
    assert.equal(AMAZON_FORWARD_TO, "tarasbulbade@gmail.com")
    assert.equal(AMAZON_FORWARD_MS, 60_000)
    assert.equal(hasForwardedFlag(`\\Seen ${AMAZON_FORWARDED_FLAG}`), true)
    assert.equal(hasForwardedFlag("\\Seen"), false)
    assert.equal(hasForwardedFlag("amazonforwarded"), true)
  })

  it("picks only Amazon letters that have not been copied yet", () => {
    const amazon = "From: Seller Notification <seller-notification@amazon.de>\nSubject: Sold\n\n"
    const copied = "From: Seller Notification <seller-notification@amazon.com>\nSubject: Old\n\n"
    const gmail = "From: Evgeniy Esaulko <esaulkoevgeniy@gmail.com>\nSubject: Test 7\n\n"
    const uk = "From: Amazon <auto-communication@amazon.co.uk>\nSubject: Dispatch\n\n"
    const transcript = [
      fetchItem("10", "\\Seen", amazon),
      fetchItem("11", `\\Seen ${AMAZON_FORWARDED_FLAG}`, copied),
      fetchItem("12", "\\Seen", gmail),
      fetchItem("13", "\\Seen", uk),
      "a3 OK Fetch completed\n",
    ].join("")
    assert.deepEqual(pendingAmazonUids(transcript), ["10", "13"])
    assert.deepEqual(pendingAmazonUids("* 0 EXISTS\na3 OK\n"), [])
  })

  it("builds a copy with the Amazon subject and leaves a Gmail letter out", () => {
    const raw = [
      "From: Seller Notification <seller-notification@amazon.de>",
      "Subject: Sold, dispatch now",
      "Date: Thu, 17 Dec 2026 13:42:15 +0000",
      "Content-Type: text/plain; charset=utf-8",
      "",
      "Order 123",
    ].join("\n")
    const letter = amazonForwardLetter(raw)
    assert.ok(letter)
    assert.equal(letter.subject, "Sold, dispatch now")
    assert.match(letter.text, /tarasbulba@broetli.com/)
    assert.match(letter.text, /seller-notification@amazon.de/)
    assert.match(letter.text, /Order 123/)
    assert.equal(
      amazonForwardLetter("From: Evgeniy <esaulkoevgeniy@gmail.com>\nSubject: Test 7\n\ncheck\n"),
      null,
    )
  })

  it("still copies an Amazon letter when the text is empty", () => {
    const letter = amazonForwardLetter("From: seller-notification@amazon.de\nSubject: Sold\n\n")
    assert.ok(letter)
    assert.equal(letter.subject, "Sold")
    assert.match(letter.text, /tarasbulbade@gmail.com|tarasbulba@broetli.com/)
  })
})
