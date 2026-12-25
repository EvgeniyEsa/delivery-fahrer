import sharp from "sharp"

export async function uprightReceiptImage(bytes: Uint8Array) {
  try {
    return await sharp(Buffer.from(bytes)).rotate().png().toBuffer()
  } catch {
    return Buffer.from(bytes)
  }
}
