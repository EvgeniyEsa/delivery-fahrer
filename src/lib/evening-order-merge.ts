export type EveningMergeLine = {
  name: string
  article: string
  quantity: number
}

export type EveningMergeRecord = {
  versions: Array<{ at: string | null; lines: EveningMergeLine[] }>
  mainMailCover?: { at: string; lines: EveningMergeLine[] }
}

export function mergeEveningLogs<T extends EveningMergeRecord>(remote: Record<string, T>, local: Record<string, T>) {
  const merged: Record<string, T> = {}
  for (const key of new Set([...Object.keys(remote), ...Object.keys(local)])) {
    const chosen = newerEveningRecord(remote[key], local[key])
    if (chosen) merged[key] = chosen
  }
  return merged
}

export function newerEveningRecord<T extends EveningMergeRecord>(remote: T | undefined, local: T | undefined) {
  if (!remote) return local
  if (!local) return remote
  const remoteAt = recordStamp(remote)
  const localAt = recordStamp(local)
  if (localAt > remoteAt) return local
  if (remoteAt > localAt) return remote
  if (local.versions.length > remote.versions.length) return local
  return remote
}

function recordStamp(record: EveningMergeRecord) {
  let latest = 0
  for (const version of record.versions) {
    const stamp = version.at ? Date.parse(version.at) : 0
    if (Number.isFinite(stamp) && stamp > latest) latest = stamp
  }
  const cover = record.mainMailCover?.at ? Date.parse(record.mainMailCover.at) : 0
  if (Number.isFinite(cover) && cover > latest) latest = cover
  return latest
}
