export const GROK_STT_URL = "https://api.grok.com/v1/stt"
export const GROK_STT_MODEL = "grok-voice-transcribe-2.0"
const MAX_BYTES = 8 * 1024 * 1024

const AUDIO_TYPES = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"]

export function grokLanguage(tag: string) {
  const value = tag.trim().toLowerCase()
  if (value.startsWith("ru")) return "ru"
  if (value.startsWith("de")) return "de"
  return ""
}

export function dictationLabel(listening: boolean, sending: boolean) {
  if (sending) return "Распознаём…"
  if (listening) return "Слушаю…"
  return "Голосом"
}

export function preferredAudioMime(supported: (mime: string) => boolean) {
  return AUDIO_TYPES.find((mime) => supported(mime)) ?? ""
}

export function recordedClip(size: number, type: string) {
  if (!Number.isFinite(size) || size <= 0) {
    return { ok: false as const, error: "Запись пустая. Скажите фразу ещё раз." }
  }
  if (size > MAX_BYTES) return { ok: false as const, error: "Запись слишком длинная." }
  const mime = type.split(";")[0]?.trim().toLowerCase() || "audio/webm"
  const ext = mime.includes("mp4") ? "m4a" : mime.includes("ogg") ? "ogg" : mime.includes("mpeg") ? "mp3" : "webm"
  return { ok: true as const, name: `dictation.${ext}`, mime }
}

export function grokTranscript(payload: unknown) {
  if (!payload || typeof payload !== "object") return null
  const text = (payload as { text?: unknown }).text
  return typeof text === "string" && text.trim() ? text.trim() : null
}

export async function transcribeWithGrok(input: {
  audio: Uint8Array
  filename: string
  mime: string
  language: string
  apiKey: string
  fetchImpl?: typeof fetch
}): Promise<{ ok: true; text: string } | { ok: false; error: string }> {
  const apiKey = input.apiKey.trim()
  if (!apiKey) return { ok: false, error: "Ключ Grok не задан." }
  const form = new FormData()
  form.append("model", GROK_STT_MODEL)
  if (input.language) form.append("language", input.language)
  const copy = new Uint8Array(input.audio.byteLength)
  copy.set(input.audio)
  form.append("file", new Blob([copy]), input.filename)
  try {
    const response = await (input.fetchImpl ?? fetch)(GROK_STT_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form,
      signal: AbortSignal.timeout(30_000),
    })
    if (!response.ok) return { ok: false, error: "Grok не распознал запись." }
    const text = grokTranscript(JSON.parse(await response.text()))
    if (!text) return { ok: false, error: "Grok не распознал запись." }
    return { ok: true, text }
  } catch {
    return { ok: false, error: "Grok не распознал запись." }
  }
}
