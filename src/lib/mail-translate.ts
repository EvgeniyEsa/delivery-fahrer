const GOOGLE_LIMIT = 1400
const MEMORY_LIMIT = 450

export function translationChunks(text: string, limit = GOOGLE_LIMIT): string[] {
  const clean = text.replace(/\r\n/g, "\n").trim()
  if (!clean) return []
  if (clean.length <= limit) return [clean]
  const chunks: string[] = []
  let current = ""
  for (const piece of clean.split(/\n{2,}/)) {
    const block = piece.trim()
    if (!block) continue
    if (block.length > limit) {
      if (current) chunks.push(current)
      current = ""
      for (let index = 0; index < block.length; index += limit) chunks.push(block.slice(index, index + limit))
      continue
    }
    const next = current ? `${current}\n\n${block}` : block
    if (next.length > limit) {
      if (current) chunks.push(current)
      current = block
    } else {
      current = next
    }
  }
  if (current) chunks.push(current)
  return chunks
}

export function sourceForRussian(text: string): "de" | "en" {
  if (/[äöüßÄÖÜ]/.test(text) || /\b(und|der|die|das|für|nicht|ich|sie|wir|bitte|mit)\b/i.test(text)) return "de"
  return "en"
}

export function googleTranslateUrl(text: string) {
  return `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=ru&dt=t&q=${encodeURIComponent(text)}`
}

export function myMemoryUrl(text: string) {
  const source = sourceForRussian(text)
  return `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${source}|ru`
}

export function translationFromGoogle(payload: unknown): string | null {
  if (!Array.isArray(payload) || !Array.isArray(payload[0])) return null
  const parts: string[] = []
  for (const row of payload[0]) {
    if (!Array.isArray(row) || typeof row[0] !== "string") return null
    parts.push(row[0])
  }
  const text = parts.join("").trim()
  return text || null
}

export function translationFromMyMemory(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null
  const row = payload as { responseStatus?: unknown; responseData?: { translatedText?: unknown } }
  if (row.responseStatus !== 200) return null
  const text = typeof row.responseData?.translatedText === "string" ? row.responseData.translatedText.trim() : ""
  if (!text || /MYMEMORY WARNING/i.test(text)) return null
  return text
}

export async function translateToRussian(text: string, fetchText: typeof fetch = fetch): Promise<string | null> {
  const chunks = translationChunks(text).slice(0, 12)
  if (chunks.length === 0) return null
  const translated: string[] = []
  for (const chunk of chunks) {
    const piece = await translateChunk(chunk, fetchText)
    if (!piece) return null
    translated.push(piece)
  }
  return translated.join("\n\n")
}

async function translateChunk(text: string, fetchText: typeof fetch): Promise<string | null> {
  const google = await ask(googleTranslateUrl(text), fetchText, translationFromGoogle)
  if (google) return google
  const pieces = translationChunks(text, MEMORY_LIMIT)
  const translated: string[] = []
  for (const piece of pieces) {
    const memory = await ask(myMemoryUrl(piece), fetchText, translationFromMyMemory)
    if (!memory) return null
    translated.push(memory)
  }
  return translated.join("\n\n")
}

async function ask(
  url: string,
  fetchText: typeof fetch,
  read: (payload: unknown) => string | null,
): Promise<string | null> {
  try {
    const response = await fetchText(url, { cache: "no-store", signal: AbortSignal.timeout(12_000) })
    if (!response.ok) return null
    return read(JSON.parse(await response.text()))
  } catch {
    return null
  }
}
