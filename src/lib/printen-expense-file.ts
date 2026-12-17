export type ExpenseUploadKind = "pdf" | "jpeg" | "png" | "heic"

export function expenseUploadKind(bytes: Uint8Array): ExpenseUploadKind | null {
  if (bytes.length >= 5 && new TextDecoder().decode(bytes.subarray(0, 5)) === "%PDF-") return "pdf"
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpeg"
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "png"
  }
  if (bytes.length >= 12 && new TextDecoder().decode(bytes.subarray(4, 8)) === "ftyp") {
    const brand = new TextDecoder().decode(bytes.subarray(8, 12)).toLowerCase()
    if (brand.startsWith("hei") || brand === "mif1" || brand === "msf1") return "heic"
  }
  return null
}

export function documentFile(bytes: Uint8Array) {
  const kind = expenseUploadKind(bytes)
  if (kind === "pdf") return { ext: "pdf" as const, type: "application/pdf" }
  if (kind === "jpeg") return { ext: "jpg" as const, type: "image/jpeg" }
  if (kind === "png") return { ext: "png" as const, type: "image/png" }
  return null
}

export function rowsFromOcrText(text: string) {
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
}
