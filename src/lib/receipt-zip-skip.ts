export function matchedReceiptFileIds(matches: ReadonlyArray<{ receiptId: string; status: string }>) {
  const ids = new Set<string>()
  for (const row of matches) {
    if (row.status !== "matched" || !row.receiptId) continue
    ids.add(row.receiptId)
    ids.add(row.receiptId.split(":")[0] ?? row.receiptId)
  }
  return ids
}

export function receiptZipPendingFiles(
  files: readonly string[],
  stored: ReadonlyArray<{ id: string; fileName: string }>,
  matchedIds: ReadonlySet<string>,
) {
  const matched = stored.filter((row) => matchedIds.has(row.id))
  const kept: string[] = []
  let skipped = 0
  for (const file of files) {
    if (zipEntryAlreadyMatched(file, matched)) skipped += 1
    else kept.push(file)
  }
  return { files: kept, skipped }
}

function zipEntryAlreadyMatched(entry: string, stored: ReadonlyArray<{ fileName: string }>) {
  const full = normalizeZipName(entry)
  const base = zipBaseName(entry)
  return stored.some((row) => {
    const saved = normalizeZipName(row.fileName)
    if (!saved) return false
    if (saved === full) return true
    if (saved.length === 120 && full.startsWith(saved)) return true
    if (!saved.includes("/") && zipBaseName(saved) === base) return true
    return false
  })
}

function normalizeZipName(name: string) {
  return name.replace(/\\/g, "/").trim().toLowerCase()
}

function zipBaseName(name: string) {
  const normalized = normalizeZipName(name)
  return normalized.split("/").pop() ?? normalized
}
