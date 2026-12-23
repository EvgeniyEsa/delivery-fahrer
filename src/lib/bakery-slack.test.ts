import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { bakerySlackCopyNeeded } from "./bakery-slack.ts"

describe("bakery slack copy", () => {
  it("posts the bakery copy when this order has not been copied yet", () => {
    assert.equal(bakerySlackCopyNeeded(undefined), true)
    assert.equal(bakerySlackCopyNeeded({ copied: false }), true)
  })

  it("does not post the same bakery copy again after a failed letter", () => {
    assert.equal(bakerySlackCopyNeeded({ copied: true }), false)
  })

  it("saves the Slack copy before the letter is sent, and skips a second post", () => {
    const mail = readFileSync(new URL("./bakery-order-mail.ts", import.meta.url), "utf8")
    const slackAt = mail.indexOf("await postSlackText([bakeryLetter.subject")
    const sendAt = mail.indexOf("sent = await deliverBakeryLetter(")
    const saveAt = mail.indexOf("await rememberBakerySlackCopy(")
    assert.equal(slackAt > 0, true)
    assert.equal(sendAt > slackAt, true)
    assert.equal(saveAt > slackAt && saveAt < sendAt, true)
    assert.match(mail, /bakerySlackCopyNeeded/)
    assert.match(mail, /await readStore\(\)/)
  })
})
