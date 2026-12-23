import { extractText, getDocumentProxy } from "unpdf"

import { invoiceRowsFromImage } from "./printen-invoice-image.ts"

function isPdf(bytes: Uint8Array) {
  return bytes.length >= 5 && new TextDecoder().decode(bytes.subarray(0, 5)) === "%PDF-"
}

export async function textFromProfitUpload(fileName: string, bytes: Uint8Array) {
  const lower = fileName.toLowerCase()
  if (lower.endsWith(".pdf") || isPdf(bytes)) {
    const pdf = await getDocumentProxy(bytes.slice())
    const extracted = await extractText(pdf, { mergePages: true })
    if (typeof extracted === "string") return extracted
    return extracted.text
  }
  const rows = await invoiceRowsFromImage(bytes)
  return rows.join("\n")
}
