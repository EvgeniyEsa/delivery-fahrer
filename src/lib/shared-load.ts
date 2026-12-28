export function sharedState<T>(key: string, create: () => T): T {
  const root = globalThis as unknown as Record<string, T | undefined>
  const name = `__deliveryManager:${key}`
  const existing = root[name]
  if (existing !== undefined) return existing
  const created = create()
  root[name] = created
  return created
}

export function chunks<T>(items: T[], size: number) {
  const out: T[][] = []
  for (let index = 0; index < items.length; index += size) out.push(items.slice(index, index + size))
  return out
}

export async function mapLimited<T, R>(items: T[], limit: number, run: (item: T) => Promise<R>) {
  const results = new Array<R>(items.length)
  let next = 0
  let failed = false
  async function worker() {
    while (!failed && next < items.length) {
      const index = next++
      try {
        results[index] = await run(items[index] as T)
      } catch (error) {
        failed = true
        throw error
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(Math.max(1, limit), items.length) }, worker))
  return results
}
