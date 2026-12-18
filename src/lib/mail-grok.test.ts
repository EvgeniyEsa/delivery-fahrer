import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { dictateInto } from "./mail-dictate.ts"
import {
  GROK_STT_MODEL,
  GROK_STT_URL,
  dictationLabel,
  grokLanguage,
  grokTranscript,
  preferredAudioMime,
  recordedClip,
  transcribeWithGrok,
} from "./mail-grok.ts"

describe("Grok dictation for a letter", () => {
  it("sends the recording to Grok and returns the recognized text", async () => {
    let auth = ""
    let url = ""
    let fields: string[] = []
    const result = await transcribeWithGrok({
      audio: new Uint8Array([1, 2, 3]),
      filename: "dictation.webm",
      mime: "audio/webm",
      language: "de",
      apiKey: "secret-grok-key",
      fetchImpl: async (input, init) => {
        url = String(input)
        auth = String((init?.headers as { Authorization?: string } | undefined)?.Authorization ?? "")
        const form = init?.body as FormData
        fields = [...form.keys()]
        const file = form.get("file")
        assert.equal(file instanceof Blob, true)
        assert.equal(form.get("model"), GROK_STT_MODEL)
        assert.equal(form.get("language"), "de")
        return Response.json({ text: "  Hallo zusammen  " })
      },
    })
    assert.equal(result.ok, true)
    if (result.ok) assert.equal(result.text, "Hallo zusammen")
    assert.equal(url, GROK_STT_URL)
    assert.equal(auth, "Bearer secret-grok-key")
    assert.deepEqual(fields, ["model", "language", "file"])
  })

  it("does not call Grok without a key and hides the key when Grok refuses", async () => {
    let called = false
    const missing = await transcribeWithGrok({
      audio: new Uint8Array([1]),
      filename: "dictation.webm",
      mime: "audio/webm",
      language: "ru",
      apiKey: "  ",
      fetchImpl: async () => {
        called = true
        return new Response("no")
      },
    })
    assert.equal(called, false)
    assert.deepEqual(missing, { ok: false, error: "Ключ Grok не задан." })

    const refused = await transcribeWithGrok({
      audio: new Uint8Array([1]),
      filename: "dictation.webm",
      mime: "audio/webm",
      language: "",
      apiKey: "super-secret-value",
      fetchImpl: async () => new Response("bad key super-secret-value", { status: 401 }),
    })
    assert.equal(refused.ok, false)
    assert.equal(JSON.stringify(refused).includes("super-secret-value"), false)
    assert.equal(grokTranscript({ text: "   " }), null)
    assert.equal(grokTranscript(null), null)
  })

  it("prepares a browser recording and writes the phrase into the letter", () => {
    assert.equal(grokLanguage("de-DE"), "de")
    assert.equal(grokLanguage("ru-RU"), "ru")
    assert.equal(preferredAudioMime((mime) => mime === "audio/webm;codecs=opus"), "audio/webm;codecs=opus")
    assert.equal(preferredAudioMime(() => false), "")
    assert.equal(recordedClip(0, "audio/webm").ok, false)
    assert.equal(recordedClip(9 * 1024 * 1024, "audio/webm").ok, false)
    assert.deepEqual(recordedClip(1200, "audio/webm;codecs=opus"), {
      ok: true,
      name: "dictation.webm",
      mime: "audio/webm",
    })
    assert.equal(recordedClip(10, "audio/mp4").ok && recordedClip(10, "audio/mp4").name, "dictation.m4a")
    const next = dictateInto("Hallo zusammen,", "könnten Sie mir", "Hallo zusammen,".length)
    assert.equal(next.text, "Hallo zusammen, könnten Sie mir")
    assert.equal(dictationLabel(false, false), "Голосом")
    assert.equal(dictationLabel(true, false), "Слушаю…")
    assert.equal(dictationLabel(false, true), "Распознаём…")
  })
})
