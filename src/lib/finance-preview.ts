export type PreviewKind = "pdf" | "jpeg" | "png" | "text"

export function previewKind(fileName: string, bytes?: Uint8Array): PreviewKind {
  const name = fileName.toLowerCase()
  if (bytes && bytes.length >= 5 && new TextDecoder().decode(bytes.subarray(0, 5)) === "%PDF-") return "pdf"
  if (bytes && bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpeg"
  if (bytes && bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "png"
  if (name.endsWith(".pdf")) return "pdf"
  if (name.endsWith(".jpg") || name.endsWith(".jpeg")) return "jpeg"
  if (name.endsWith(".png")) return "png"
  return "text"
}

export function previewMedia(kind: PreviewKind) {
  if (kind === "jpeg" || kind === "png") return "image" as const
  if (kind === "pdf") return "pdf-page" as const
  return "text" as const
}

export function financeFileHref(kind: "receipt" | "auszug", id = "", preview = false) {
  const params = new URLSearchParams({ kind })
  if (id) params.set("id", id)
  if (preview) params.set("preview", "1")
  return `/finance/file?${params.toString()}`
}

export function cookiePathCovers(cookiePath: string, requestPath: string) {
  if (cookiePath === requestPath) return true
  if (!requestPath.startsWith(cookiePath)) return false
  if (cookiePath.endsWith("/")) return true
  return requestPath.charAt(cookiePath.length) === "/"
}
