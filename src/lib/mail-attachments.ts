export type MailFile = {
  filename: string
  contentType: string
  bytes: Uint8Array
}

export type MailAttachmentInfo = {
  index: number
  filename: string
  contentType: string
  size: number
}

const MAX_FILE = 8 * 1024 * 1024
const MAX_FILES = 5
const ALLOWED = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "text/plain",
  "text/csv",
  "application/csv",
])

export function outgoingAttachments(
  files: Array<{ name: string; type: string; bytes: Uint8Array }>,
): { ok: true; files: MailFile[] } | { ok: false; error: string } {
  if (files.length > MAX_FILES) return { ok: false, error: "Можно прикрепить не больше 5 файлов." }
  const ready: MailFile[] = []
  for (const file of files) {
    const filename = safeFilename(file.name)
    const contentType = fileType(filename, file.type, file.bytes)
    if (!contentType) return { ok: false, error: `Файл ${filename} не подходит. Нужен PDF, JPEG, PNG, CSV или текст.` }
    if (file.bytes.byteLength < 1 || file.bytes.byteLength > MAX_FILE) {
      return { ok: false, error: `Файл ${filename} пустой или больше 8 МБ.` }
    }
    ready.push({ filename, contentType, bytes: file.bytes })
  }
  return { ok: true, files: ready }
}

export function letterAttachments(raw: string): Array<MailFile & { index: number }> {
  const message = raw.replace(/\r\n/g, "\n").replace(/^\n/, "")
  const found: Array<MailFile & { index: number }> = []
  collect(message, found)
  return found.map((file, index) => ({ ...file, index }))
}

export function attachmentInfos(raw: string): MailAttachmentInfo[] {
  return letterAttachments(raw).map((file) => ({
    index: file.index,
    filename: file.filename,
    contentType: file.contentType,
    size: file.bytes.byteLength,
  }))
}

function collect(message: string, found: Array<MailFile & { index: number }>) {
  const splitAt = message.indexOf("\n\n")
  const header = splitAt < 0 ? message : message.slice(0, splitAt)
  const body = splitAt < 0 ? "" : message.slice(splitAt + 2)
  const type = headerField(header, "Content-Type")
  if (/multipart\//i.test(type)) {
    const boundary = /boundary="?([^";]+)"?/i.exec(type)?.[1]
    if (!boundary) return
    for (const part of body.split(`--${boundary}`)) {
      const trimmed = part.replace(/^\n/, "")
      if (!trimmed.trim() || trimmed.startsWith("--")) continue
      collect(trimmed, found)
    }
    return
  }
  const disposition = headerField(header, "Content-Disposition")
  const filename = filenameFrom(disposition) || filenameFrom(type)
  const attached = /attachment/i.test(disposition) || Boolean(filename && !/^text\/(plain|html)/i.test(type))
  if (!attached || !filename) return
  const bytes = decodeTransfer(body.replace(/\n$/, ""), headerField(header, "Content-Transfer-Encoding"))
  if (bytes.byteLength === 0) return
  found.push({
    index: found.length,
    filename: safeFilename(filename),
    contentType: type.split(";")[0]?.trim() || "application/octet-stream",
    bytes,
  })
}

function fileType(filename: string, type: string, bytes: Uint8Array) {
  const lower = filename.toLowerCase()
  if (bytes.byteLength >= 5 && new TextDecoder().decode(bytes.subarray(0, 5)) === "%PDF-") return "application/pdf"
  if (bytes.byteLength >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg"
  if (bytes.byteLength >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png"
  if (lower.endsWith(".csv") || type === "text/csv" || type === "application/csv") return "text/csv"
  if (lower.endsWith(".txt") || type === "text/plain") return "text/plain"
  if (ALLOWED.has(type)) return type
  return ""
}

function safeFilename(name: string) {
  const base = name.split(/[/\\]/).pop()?.replace(/[\r\n"]/g, "").trim() || "file"
  return base.slice(0, 120)
}

function filenameFrom(header: string) {
  const star = /filename\*=(?:UTF-8''|utf-8'')([^;]+)/i.exec(header)?.[1]
  if (star) {
    try {
      return decodeURIComponent(star.trim().replace(/^"|"$/g, ""))
    } catch {
      return star.trim()
    }
  }
  return /filename="?([^";]+)"?/i.exec(header)?.[1]?.trim() || /name="?([^";]+)"?/i.exec(header)?.[1]?.trim() || ""
}

function headerField(raw: string, name: string) {
  const unfolded = raw.replace(/\n[ \t]+/g, " ")
  const match = new RegExp(`^${name}:[ \\t]*(.*)$`, "im").exec(unfolded)
  return match?.[1]?.trim() ?? ""
}

function decodeTransfer(value: string, encoding: string) {
  const compact = value.replace(/\r\n/g, "\n")
  if (encoding.toLowerCase() === "base64") return decodeBase64(compact.replace(/\s/g, ""))
  if (encoding.toLowerCase() !== "quoted-printable") return latin1Bytes(compact)
  const bytes: number[] = []
  for (let index = 0; index < compact.length; index += 1) {
    const char = compact[index] ?? ""
    if (char === "=" && compact[index + 1] === "\n") index += 1
    else if (char === "=" && index + 2 < compact.length) {
      const byte = Number.parseInt(compact.slice(index + 1, index + 3), 16)
      if (Number.isFinite(byte)) bytes.push(byte)
      index += 2
    } else bytes.push(char.charCodeAt(0) & 0xff)
  }
  return Uint8Array.from(bytes)
}

function decodeBase64(value: string) {
  try {
    return Uint8Array.from(Buffer.from(value, "base64"))
  } catch {
    return new Uint8Array()
  }
}

function latin1Bytes(value: string) {
  const bytes = new Uint8Array(value.length)
  for (let index = 0; index < value.length; index += 1) bytes[index] = value.charCodeAt(index) & 0xff
  return bytes
}
