import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { draftGermanReply, GROK_CHAT_MODEL, GROK_CHAT_URL, grokDraftText, replyWithDraft } from "./mail-draft.ts"

const letter = "Können Sie die Rechnung an eine andere Bankverbindung schicken?"

describe("German reply draft", () => {
  it("places the German answer above the quoted letter", () => {
    assert.equal(
      replyWithDraft("Sehr geehrte Damen und Herren,\n\nvielen Dank.", "\n\n> Können Sie"),
      "Sehr geehrte Damen und Herren,\n\nvielen Dank.\n\n> Können Sie",
    )
  })

  it("asks for the tone before calling Grok", async () => {
    let called = 0
    const result = await draftGermanReply({
      letter,
      instruction: "   ",
      apiKey: "secret",
      fetchImpl: async () => {
        called += 1
        return Response.json({})
      },
    })
    assert.equal(result.ok, false)
    if (!result.ok) assert.equal(result.error, "Напишите, в каком ключе ответить.")
    assert.equal(called, 0)
  })

  it("does not invent a reply when the incoming letter is empty", async () => {
    const result = await draftGermanReply({ letter: "", instruction: "вежливо", apiKey: "secret" })
    assert.equal(result.ok, false)
    if (!result.ok) assert.equal(result.error, "В письме нет текста.")
  })

  it("does not call Grok without a key", async () => {
    let called = 0
    const result = await draftGermanReply({
      letter,
      instruction: "вежливо согласись",
      apiKey: "",
      fetchImpl: async () => {
        called += 1
        return Response.json({})
      },
    })
    assert.equal(result.ok, false)
    if (!result.ok) assert.equal(result.error, "Ключ Grok не задан.")
    assert.equal(called, 0)
  })

  it("returns only the German text Grok wrote", async () => {
    let url = ""
    let model = ""
    const result = await draftGermanReply({
      letter,
      instruction: "вежливо подтверди, что отправим счёт на новый счёт",
      apiKey: "secret-grok-key",
      fetchImpl: async (input, init) => {
        url = String(input)
        const body = JSON.parse(String(init?.body))
        model = body.model
        assert.equal(body.messages[1].content.includes(letter), true)
        assert.equal(body.messages[1].content.includes("вежливо подтверди"), true)
        return Response.json({
          choices: [{ message: { content: "  Sehr geehrte Damen und Herren,\n\nwir senden die Rechnung.  " } }],
        })
      },
    })
    assert.equal(url, GROK_CHAT_URL)
    assert.equal(model, GROK_CHAT_MODEL)
    assert.equal(result.ok, true)
    if (result.ok) assert.equal(result.text, "Sehr geehrte Damen und Herren,\n\nwir senden die Rechnung.")
  })

  it("reads the assistant text and ignores an empty answer", () => {
    assert.equal(grokDraftText({ choices: [{ message: { content: "Hallo" } }] }), "Hallo")
    assert.equal(grokDraftText({ choices: [{ message: { content: "  " } }] }), null)
    assert.equal(grokDraftText({}), null)
  })

  it("reports a failed draft and does not send the letter", async () => {
    const result = await draftGermanReply({
      letter,
      instruction: "коротко",
      apiKey: "secret",
      fetchImpl: async () => new Response("no", { status: 500 }),
    })
    assert.equal(result.ok, false)
    if (!result.ok) assert.equal(result.error, "Grok не составил ответ.")
    const form = readFileSync(new URL("../app/(dashboard)/mail/compose-form.tsx", import.meta.url), "utf8")
    const pane = readFileSync(new URL("../components/mail-pane.tsx", import.meta.url), "utf8")
    assert.match(form, /Составить/)
    assert.equal(form.includes("draftGermanReply"), false)
    assert.match(pane, /groupLettersByCorrespondent\(letters, party\)/)
    assert.equal(pane.includes("groupLettersByDay(letters)"), false)
  })
})
