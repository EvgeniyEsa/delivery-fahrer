import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

describe("compose fields", () => {
  it("does not show a sample address in the copy fields", () => {
    const source = readFileSync(new URL("./compose-form.tsx", import.meta.url), "utf8")
    assert.equal(source.includes("адрес, адрес"), false)
    assert.match(source, /id="mail-cc"/)
    assert.equal(source.includes("mail-bcc"), false)
    assert.equal(source.includes("Скрытая копия"), false)
  })

  it("lists an attached file and lets it be removed before sending", () => {
    const source = readFileSync(new URL("./compose-form.tsx", import.meta.url), "utf8")
    assert.match(source, /Прикрепить/)
    assert.match(source, /Удалить/)
    assert.match(source, /removeAttachment/)
    assert.match(source, /Просмотр/)
  })

  it("puts a paperclip attach button above the letter text and next to send", () => {
    const source = readFileSync(new URL("./compose-form.tsx", import.meta.url), "utf8")
    assert.match(source, /Paperclip/)
    assert.match(source, /data-mail-attach/)
    assert.match(source, /type="file"/)
    assert.match(source, /name="attachment"/)
    assert.match(source, /fileInput\.current\?\.click\(\)/)
    const subjectAt = source.indexOf('id="mail-subject"')
    const attachAt = source.indexOf("data-mail-attach")
    const bodyAt = source.indexOf('id="mail-body"')
    const sendAt = source.indexOf("Отправить")
    const sendAttachAt = source.lastIndexOf("data-mail-attach")
    assert.equal(attachAt > subjectAt, true)
    assert.equal(bodyAt > attachAt, true)
    assert.equal(sendAttachAt > bodyAt, true)
    assert.equal(sendAt > sendAttachAt, true)
  })
})
