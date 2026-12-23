const HOVER_CHARS = 800

export function letterEmailAddress(header: string) {
  const angle = /<([^<>\s]+@[^<>\s]+)>/.exec(header)
  if (angle) return angle[1].toLowerCase()
  const bare = header.trim()
  const match = /[^\s<>]+@[^\s<>]+/.exec(bare)
  return match ? match[0].replace(/[>,;]+$/, "").toLowerCase() : ""
}

export function letterDisplayName(header: string) {
  const trimmed = header.replace(/\s+/g, " ").trim()
  const name = trimmed.replace(/<[^>]*>/g, "").replaceAll('"', "").trim()
  if (name && !name.includes("@")) return name
  return letterEmailAddress(trimmed)
}

export function realLetterAddress(letter: {
  from: string
  returnPath?: string
  replyTo?: string
  sender?: string
}) {
  const path = letterEmailAddress(letter.returnPath ?? "")
  if (path) return path
  const sender = letterEmailAddress(letter.sender ?? "")
  if (sender) return sender
  return letterEmailAddress(letter.from)
}

export function letterHoverPreview(letter: {
  from: string
  returnPath?: string
  replyTo?: string
  sender?: string
  subject: string
  body: string
}) {
  const address = realLetterAddress(letter) || "адрес не указан"
  const subject = letter.subject.trim() || "без темы"
  const body = letter.body.trim() || "В письме нет текста."
  const clipped = body.length > HOVER_CHARS ? `${body.slice(0, HOVER_CHARS).trim()}…` : body
  return [`Настоящий адрес: ${address}`, subject, clipped].join("\n")
}
