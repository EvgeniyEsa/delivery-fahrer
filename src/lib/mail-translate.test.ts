import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  googleTranslateUrl,
  myMemoryUrl,
  sourceForRussian,
  translationChunks,
  translationFromGoogle,
  translationFromMyMemory,
  translateToRussian,
} from "./mail-translate.ts"

describe("translate an open letter into Russian", () => {
  it("reads the Russian sentences Google returns", () => {
    assert.equal(
      translationFromGoogle([
        [
          ["Есть ли доплата ", "Are there any extra fees ", null, null, 1],
          ["при оплате на сайте?", "when paying through your website?", null, null, 1],
        ],
        null,
        "en",
      ]),
      "Есть ли доплата при оплате на сайте?",
    )
  })

  it("reads a MyMemory translation and ignores a quota warning", () => {
    assert.equal(
      translationFromMyMemory({ responseStatus: 200, responseData: { translatedText: "Привет" } }),
      "Привет",
    )
    assert.equal(
      translationFromMyMemory({ responseStatus: 200, responseData: { translatedText: "MYMEMORY WARNING: limit" } }),
      null,
    )
    assert.equal(translationFromGoogle({}), null)
  })

  it("keeps a short letter whole and splits a long one on paragraphs", () => {
    assert.deepEqual(translationChunks("Are there any extra fees?"), ["Are there any extra fees?"])
    assert.deepEqual(translationChunks(""), [])
    const long = `${"A".repeat(20)}\n\n${"B".repeat(20)}`
    assert.deepEqual(translationChunks(long, 25), ["A".repeat(20), "B".repeat(20)])
  })

  it("sends German to the German pair and English to the English pair", () => {
    assert.equal(sourceForRussian("Gibt es eine Lieferung für morgen?"), "de")
    assert.equal(sourceForRussian("Are there any extra fees?"), "en")
    assert.match(googleTranslateUrl("Hello"), /tl=ru/)
    assert.match(googleTranslateUrl("Hello"), /sl=auto/)
    assert.match(myMemoryUrl("für morgen"), /langpair=de\|ru/)
    assert.match(myMemoryUrl("extra fees"), /langpair=en\|ru/)
  })

  it("shows the Google translation", async () => {
    const result = await translateToRussian("Hello", async () => Response.json([[["Привет", "Hello"]]]))
    assert.equal(result, "Привет")
  })

  it("uses the second service when Google does not answer", async () => {
    const result = await translateToRussian("Hello", async (input) => {
      const url = String(input)
      if (url.includes("translate.googleapis.com")) return new Response("no", { status: 500 })
      return Response.json({ responseStatus: 200, responseData: { translatedText: "Привет" } })
    })
    assert.equal(result, "Привет")
  })

  it("does not invent a translation when both services fail", async () => {
    const result = await translateToRussian("Hello", async () => new Response("no", { status: 500 }))
    assert.equal(result, null)
    assert.equal(await translateToRussian("   "), null)
  })
})
