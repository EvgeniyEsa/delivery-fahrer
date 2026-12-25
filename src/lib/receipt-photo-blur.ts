import sharp from "sharp"

import { expenseUploadKind } from "./printen-expense-file.ts"
import { RECEIPT_UNCLEAR_NOTE } from "./receipt-photo-blur-note.ts"

export { RECEIPT_UNCLEAR_NOTE }

const BLUR_VARIANCE_MAX = 80
const SHORT_SIDE_MIN = 360
const OCR_CONFIDENCE_MIN = 50

export async function receiptPhotoUnclear(bytes: Uint8Array, confidence?: number | null) {
  const kind = expenseUploadKind(bytes)
  if (kind !== "jpeg" && kind !== "png") return false
  try {
    const image = sharp(Buffer.from(bytes)).rotate()
    const meta = await image.metadata()
    const width = meta.width ?? 0
    const height = meta.height ?? 0
    const shortSide = Math.min(width, height)
    if (shortSide > 0 && shortSide < SHORT_SIDE_MIN) return true
    if (typeof confidence === "number" && Number.isFinite(confidence) && confidence < OCR_CONFIDENCE_MIN) return true
    const variance = await laplacianVariance(bytes)
    return variance < BLUR_VARIANCE_MAX
  } catch {
    return false
  }
}

async function laplacianVariance(bytes: Uint8Array) {
  const { data, info } = await sharp(Buffer.from(bytes))
    .rotate()
    .greyscale()
    .resize(480, 480, { fit: "inside", withoutEnlargement: true })
    .raw()
    .toBuffer({ resolveWithObject: true })
  const width = info.width
  const height = info.height
  if (width < 3 || height < 3) return BLUR_VARIANCE_MAX
  let sum = 0
  let sumSq = 0
  let count = 0
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const i = y * width + x
      const value =
        (data[i - width] ?? 0) +
        (data[i - 1] ?? 0) +
        (data[i + 1] ?? 0) +
        (data[i + width] ?? 0) -
        4 * (data[i] ?? 0)
      sum += value
      sumSq += value * value
      count += 1
    }
  }
  if (count === 0) return BLUR_VARIANCE_MAX
  const mean = sum / count
  return sumSq / count - mean * mean
}
