import { mkdir } from "node:fs/promises"

import { createWorker, type Worker } from "tesseract.js"

import { rowsFromOcrText } from "@/lib/printen-expense-file"
import { uprightReceiptImage } from "@/lib/receipt-image-orient"

const CACHE = "/tmp/tesseract"

let pending: Promise<Worker> | null = null

async function reader() {
  if (!pending) {
    pending = (async () => {
      await mkdir(CACHE, { recursive: true })
      return createWorker("deu+eng", 1, { cachePath: CACHE })
    })().catch((error: unknown) => {
      pending = null
      throw error
    })
  }
  return pending
}

export async function invoiceRowsFromImage(bytes: Uint8Array) {
  return (await invoiceReadFromImage(bytes)).rows
}

export async function invoiceReadFromImage(bytes: Uint8Array) {
  const worker = await reader()
  try {
    const upright = await uprightReceiptImage(bytes)
    const result = await worker.recognize(upright, { rotateAuto: true })
    return {
      rows: rowsFromOcrText(result.data.text ?? ""),
      confidence: result.data.confidence ?? 0,
    }
  } catch (error) {
    await worker.terminate().catch(() => undefined)
    pending = null
    throw error
  }
}
