type SaveResult = { ok: boolean }

export function shareDeliverySaves<A extends [string, boolean, string?, string?, string?], R extends SaveResult>(
  save: (...args: A) => Promise<R>,
) {
  const sending = new Map<string, Promise<R>>()
  return (...args: A) => {
    const [stopId, shopify, day = "", at = "", reason = ""] = args
    const key = JSON.stringify([stopId, shopify, day, at, reason])
    const pending = sending.get(key)
    if (pending) return pending
    const run = (async () => save(...args))().finally(() => {
      if (sending.get(key) === run) sending.delete(key)
    })
    sending.set(key, run)
    return run
  }
}

export function coalesceRuns(run: () => Promise<void>) {
  let active: Promise<void> | null = null
  let again = false
  return () => {
    if (active) {
      again = true
      return active
    }
    active = (async () => {
      try {
        do {
          again = false
          await run()
        } while (again)
      } finally {
        active = null
      }
    })()
    return active
  }
}
