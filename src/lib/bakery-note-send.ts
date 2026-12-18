async function commitNoteManifestOnce(
  read: () => Promise<Record<string, string>>,
  write: (manifest: Record<string, string>) => Promise<boolean>,
  notePath: string,
  takenAt: string,
) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const manifest = await read()
    if (manifest[notePath] === takenAt) return true
    const wrote = await write({ ...manifest, [notePath]: takenAt })
    if (!wrote) continue
    const seen = await read()
    if (seen[notePath] === takenAt) return true
  }
  return false
}

let manifestChain: Promise<unknown> = Promise.resolve()

export function commitNoteManifest(
  read: () => Promise<Record<string, string>>,
  write: (manifest: Record<string, string>) => Promise<boolean>,
  notePath: string,
  takenAt: string,
) {
  const run = manifestChain.then(
    () => commitNoteManifestOnce(read, write, notePath, takenAt),
    () => commitNoteManifestOnce(read, write, notePath, takenAt),
  )
  manifestChain = run.then(
    () => undefined,
    () => undefined,
  )
  return run
}

let chain: Promise<unknown> = Promise.resolve()

export function enqueueNoteUpload<T>(job: () => Promise<T>): Promise<T> {
  const run = chain.then(job, job)
  chain = run.then(
    () => undefined,
    () => undefined,
  )
  return run
}

export async function sendStagedNote(
  id: string,
  upload: () => Promise<boolean>,
  drop: (id: string) => Promise<void> | void,
) {
  let ok = false
  try {
    ok = await upload()
  } catch {
    ok = false
  }
  if (ok) await drop(id)
  return ok
}
