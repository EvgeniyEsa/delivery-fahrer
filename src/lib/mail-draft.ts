export const GROK_CHAT_URL = "https://api.x.ai/v1/chat/completions"
export const GROK_CHAT_MODEL = "grok-4"

export function replyWithDraft(german: string, quoted: string) {
  const letter = german.trim()
  const tail = quoted.replace(/^\n+/, "").trim()
  if (!letter) return quoted
  if (!tail) return letter
  return `${letter}\n\n${tail}`
}

export function grokDraftText(payload: unknown) {
  if (!payload || typeof payload !== "object") return null
  const choices = (payload as { choices?: unknown }).choices
  if (!Array.isArray(choices) || !choices[0] || typeof choices[0] !== "object") return null
  const message = (choices[0] as { message?: unknown }).message
  if (!message || typeof message !== "object") return null
  const content = (message as { content?: unknown }).content
  return typeof content === "string" && content.trim() ? content.trim() : null
}

export async function draftGermanReply(input: {
  letter: string
  instruction: string
  apiKey: string
  fetchImpl?: typeof fetch
}): Promise<{ ok: true; text: string } | { ok: false; error: string }> {
  const letter = input.letter.trim().slice(0, 20_000)
  const instruction = input.instruction.trim().slice(0, 2_000)
  if (!letter) return { ok: false, error: "В письме нет текста." }
  if (!instruction) return { ok: false, error: "Напишите, в каком ключе ответить." }
  const apiKey = input.apiKey.trim()
  if (!apiKey) return { ok: false, error: "Ключ Grok не задан." }
  try {
    const response = await (input.fetchImpl ?? fetch)(GROK_CHAT_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: GROK_CHAT_MODEL,
        temperature: 0.3,
        messages: [
          {
            role: "system",
            content:
              "Du schreibst die Antwort einer Bäckerei. Antworte nur auf Deutsch, als E-Mail-Text. Keine Betreffzeile, kein Zitat der eingehenden Mail, kein Kommentar. Siezen, außer die Anweisung sagt ausdrücklich Du. Erfinde keine Fakten, Preise oder Termine, die weder in der Mail noch in der Anweisung stehen.",
          },
          {
            role: "user",
            content: `Eingehende Mail:\n${letter}\n\nAnweisung:\n${instruction}`,
          },
        ],
      }),
      signal: AbortSignal.timeout(30_000),
    })
    if (!response.ok) return { ok: false, error: "Grok не составил ответ." }
    const text = grokDraftText(JSON.parse(await response.text()))
    if (!text) return { ok: false, error: "Grok не составил ответ." }
    return { ok: true, text }
  } catch {
    return { ok: false, error: "Grok не составил ответ." }
  }
}
