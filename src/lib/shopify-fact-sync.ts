import { addDays } from "./delivery-date.ts"
import type { ShopifyOrderFacts } from "./shopify.ts"

export const FACT_FRESH_MS = 60_000
export const FACT_SYNC_OVERLAP_MS = 15 * 60_000
export const FACT_FULL_SYNC_MS = 6 * 60 * 60_000

export type FactSnapshot = {
  syncedAt: number
  fullAt: number
  facts: Map<string, ShopifyOrderFacts>
}

type FactMap = Map<string, ShopifyOrderFacts>

export type FactSyncDeps = {
  fetchByIds: (ids: string[]) => Promise<FactMap>
  fetchUpdatedSince: (since: number) => Promise<FactMap | null>
  load: () => Promise<FactSnapshot | null>
  save: (snapshot: FactSnapshot) => Promise<unknown>
  now: () => number
  today: () => string
}

export function factNeedsDirectRead(fact: ShopifyOrderFacts, today: string) {
  if (fact.deliveryDate) return fact.deliveryDate >= addDays(today, -2)
  const created = fact.createdAt.slice(0, 10)
  return !created || created >= addDays(today, -14)
}

export function createFactSync(deps: FactSyncDeps) {
  const fresh = new Map<string, { at: number; fact: ShopifyOrderFacts }>()
  const invalidated = new Map<string, number>()
  let snapshot: FactSnapshot | null = null
  let hydrated: Promise<void> | null = null
  let chain: Promise<unknown> = Promise.resolve()
  let generation = 0
  let reconciling = false

  function hydrate() {
    hydrated ??= deps
      .load()
      .then((loaded) => {
        if (!loaded) return
        for (const id of invalidated.keys()) loaded.facts.delete(id)
        snapshot = loaded
      })
      .catch(() => {})
    return hydrated
  }

  let savedAt = 0
  let savedBody = ""
  function persist(force = false) {
    if (!snapshot) return
    const body = JSON.stringify([snapshot.fullAt, [...snapshot.facts]])
    if (!force && body === savedBody && snapshot.syncedAt - savedAt < 5 * 60_000) return
    savedBody = body
    savedAt = snapshot.syncedAt
    void deps.save(snapshot).catch(() => {})
  }

  function remember(id: string, fact: ShopifyOrderFacts, at: number, started: number) {
    if ((invalidated.get(id) ?? 0) > started) return
    snapshot?.facts.set(id, fact)
    fresh.set(id, { at, fact })
  }

  function forget(id: string, started: number) {
    if ((invalidated.get(id) ?? 0) > started) return
    snapshot?.facts.delete(id)
    fresh.delete(id)
  }

  function cached(ids: string[]) {
    const now = deps.now()
    const facts: FactMap = new Map()
    const missing: string[] = []
    for (const id of ids) {
      const row = fresh.get(id)
      if (row && now - row.at < FACT_FRESH_MS) facts.set(id, row.fact)
      else missing.push(id)
    }
    return { facts, missing }
  }

  async function reconcile() {
    if (reconciling || !snapshot) return
    reconciling = true
    const started = generation
    const start = deps.now()
    const before = new Map(snapshot.facts)
    try {
      const fetched = await deps.fetchByIds([...before.keys()])
      if (!snapshot) return
      for (const [id, previous] of before) {
        if (snapshot.facts.get(id) !== previous || (invalidated.get(id) ?? 0) > started) continue
        const fact = fetched.get(id)
        if (!fact) forget(id, started)
        else snapshot.facts.set(id, fact)
      }
      snapshot.fullAt = start
      persist()
    } catch {
      // The next refresh tries the full check again.
    } finally {
      reconciling = false
    }
  }

  async function refresh(ids: string[]) {
    const { facts, missing } = cached(ids)
    if (missing.length === 0) return facts
    await hydrate()
    const started = generation
    const start = deps.now()
    const known = snapshot
    let changed: FactMap | null = null
    if (known && missing.some((id) => known.facts.has(id))) {
      changed = await deps.fetchUpdatedSince(known.syncedAt - FACT_SYNC_OVERLAP_MS).catch(() => null)
      if (changed) {
        for (const [id, fact] of changed) {
          if (known.facts.has(id) && (invalidated.get(id) ?? 0) <= started) known.facts.set(id, fact)
        }
        known.syncedAt = start
      }
    }

    const today = deps.today()
    const direct = missing.filter((id) => {
      const fact = changed ? known?.facts.get(id) : undefined
      return !fact || factNeedsDirectRead(fact, today)
    })
    const fetched = direct.length > 0 ? await deps.fetchByIds(direct) : new Map<string, ShopifyOrderFacts>()
    const at = deps.now()
    if (!snapshot) snapshot = { syncedAt: start, fullAt: start, facts: new Map() }
    const directSet = new Set(direct)
    for (const id of missing) {
      const fact = directSet.has(id) ? fetched.get(id) : snapshot.facts.get(id)
      if (!fact) {
        forget(id, started)
        continue
      }
      facts.set(id, fact)
      remember(id, fact, at, started)
    }
    for (const [id, fact] of fetched) {
      if (directSet.has(id)) continue
      facts.set(id, fact)
      remember(id, fact, at, started)
    }
    persist()
    if (at - snapshot.fullAt >= FACT_FULL_SYNC_MS) void reconcile()
    return facts
  }

  return {
    get(shopifyOrderIds: string[]) {
      const ids = [...new Set(shopifyOrderIds.filter(Boolean))]
      const { facts, missing } = cached(ids)
      if (missing.length === 0) return Promise.resolve(facts)
      const run = chain.then(() => refresh(ids))
      chain = run.catch(() => {})
      return run
    },
    invalidate(id: string) {
      invalidated.set(id, ++generation)
      fresh.delete(id)
      snapshot?.facts.delete(id)
      if (snapshot) persist(true)
      else void hydrate().then(() => persist(true))
    },
    patch(id: string, change: Partial<ShopifyOrderFacts>) {
      const current = fresh.get(id)?.fact ?? snapshot?.facts.get(id)
      if (!current) {
        this.invalidate(id)
        return
      }
      invalidated.set(id, ++generation)
      const fact = { ...current, ...change }
      fresh.set(id, { at: deps.now(), fact })
      snapshot?.facts.set(id, fact)
      persist(true)
    },
  }
}
