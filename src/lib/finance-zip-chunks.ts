export const FINANCE_ZIP_CHUNK = 4 * 1024 * 1024
export const FINANCE_ZIP_DIRECT_MAX = 8 * 1024 * 1024

export function financeZipNeedsChunks(file: { name: string; size: number }) {
  return file.name.toLowerCase().endsWith(".zip") && file.size > FINANCE_ZIP_DIRECT_MAX
}

export function financeZipChunkCount(size: number) {
  if (size <= 0) return 0
  return Math.ceil(size / FINANCE_ZIP_CHUNK)
}

export function splitFinanceZipChunks(bytes: Uint8Array) {
  const chunks: Uint8Array[] = []
  for (let offset = 0; offset < bytes.byteLength; offset += FINANCE_ZIP_CHUNK) {
    chunks.push(bytes.subarray(offset, Math.min(bytes.byteLength, offset + FINANCE_ZIP_CHUNK)))
  }
  return chunks
}

export function assembleFinanceZipChunks(chunks: readonly Uint8Array[]) {
  if (chunks.length === 0) return null
  if (chunks.some((chunk) => chunk.byteLength === 0)) return null
  const total = chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0)
  const out = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    out.set(chunk, offset)
    offset += chunk.byteLength
  }
  return out
}

export async function sendFinanceZipChunks(
  file: File,
  begin: (size: number, name: string) => Promise<{ ok: true; id: string } | { ok: false; error: string }>,
  write: (id: string, index: number, chunk: Blob) => Promise<{ ok: true } | { ok: false; error: string }>,
  onProgress?: (done: number, total: number) => void,
) {
  const started = await begin(file.size, file.name)
  if (!started.ok) return started
  const uploadId = started.id
  const count = financeZipChunkCount(file.size)
  onProgress?.(0, count)
  let next = 0
  let done = 0
  let failed: { ok: false; error: string } | null = null
  async function worker() {
    while (!failed) {
      const index = next
      next += 1
      if (index >= count) return
      const start = index * FINANCE_ZIP_CHUNK
      const chunk = file.slice(start, Math.min(file.size, start + FINANCE_ZIP_CHUNK))
      const written = await write(uploadId, index, chunk)
      if (!written.ok) {
        failed = written
        return
      }
      done += 1
      onProgress?.(done, count)
    }
  }
  await Promise.all([worker(), worker(), worker()])
  return failed ?? started
}
