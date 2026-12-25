export function receiptDraftHref(uploadId: string, entry: string, preview = false) {
  const params = new URLSearchParams({ kind: "receipt-draft", id: uploadId, entry })
  if (preview) params.set("preview", "1")
  return `/finance/file?${params.toString()}`
}

export function receiptQueuePreview<T extends { entry: string; fileName: string }>(entries: readonly T[], index: number) {
  const current = entries[index] ?? null
  const next = entries[index + 1] ?? null
  return { current, next, last: current != null && next == null }
}

export function receiptQueueShowsSkip(duplicate: boolean, skipped: number) {
  return duplicate || skipped > 0
}
