export function dictateInto(current: string, said: string, at: number) {
  const spoken = said.replace(/\s+/g, " ").trim()
  const cursor = Math.max(0, Math.min(Number.isFinite(at) ? at : current.length, current.length))
  if (!spoken) return { text: current, cursor }
  const before = current.slice(0, cursor)
  const after = current.slice(cursor)
  const lead = before.length > 0 && !/\s$/.test(before) ? " " : ""
  const trail = after.length > 0 && !/^\s/.test(after) ? " " : ""
  const text = `${before}${lead}${spoken}${trail}${after}`
  return { text, cursor: before.length + lead.length + spoken.length }
}

export function dictateHint(error: string) {
  if (error === "not-allowed" || error === "service-not-allowed") return "Разрешите микрофон."
  if (error === "no-speech") return "Речь не слышно. Говорите ближе к телефону."
  if (error === "audio-capture") return "Микрофон не найден."
  if (error === "aborted") return ""
  return "Диктовка остановилась."
}
