export const OFFICE_LOGIN_FAIL_LIMIT = 3
export const OFFICE_LOGIN_LOCK_MS = 15 * 60 * 1000
export const OFFICE_LOGIN_WARN_TITLE = "Мы заметили вашу активность"
export const OFFICE_LOGIN_WARN_TEXT =
  "Три неверные попытки входа в админку уже записаны. Мы фиксируем, откуда идёт подбор пароля, и эти данные могут быть переданы в полицию. Вход по паролю закрыт на 15 минут."
export const OFFICE_LOGIN_WARN = "office-login-warn"

export type OfficeLoginClient = {
  fails: number
  lockedUntil: string
  lastAt: string
}

export type OfficeLoginGuard = {
  clients: Record<string, OfficeLoginClient>
}

export function emptyOfficeLoginGuard(): OfficeLoginGuard {
  return { clients: {} }
}

export function officeClientKey(forwardedFor: string | null, realIp: string | null) {
  const forwarded = (forwardedFor ?? "").split(",")[0]?.trim() ?? ""
  if (forwarded) return forwarded
  const real = (realIp ?? "").trim()
  return real || "unknown"
}

export function parseOfficeLoginGuard(value: unknown): OfficeLoginGuard {
  if (typeof value === "string") {
    try {
      return parseOfficeLoginGuard(JSON.parse(value))
    } catch {
      return emptyOfficeLoginGuard()
    }
  }
  if (!value || typeof value !== "object") return emptyOfficeLoginGuard()
  const clients = (value as { clients?: unknown }).clients
  if (!clients || typeof clients !== "object") return emptyOfficeLoginGuard()
  const next: OfficeLoginGuard = emptyOfficeLoginGuard()
  for (const [key, row] of Object.entries(clients as Record<string, unknown>)) {
    const client = readClient(row)
    if (!key || !client) continue
    next.clients[key] = client
  }
  return next
}

export function officeLoginLocked(book: OfficeLoginGuard, key: string, now: number) {
  const until = Date.parse(book.clients[key]?.lockedUntil ?? "")
  return Number.isFinite(until) && until > now
}

export function officeLoginWarn(book: OfficeLoginGuard, key: string, now: number) {
  return officeLoginLocked(book, key, now)
}

export function recordOfficeLoginFailure(book: OfficeLoginGuard, key: string, now: number): OfficeLoginGuard {
  const current = freshClient(book.clients[key], now)
  const fails = current.fails + 1
  const lockedUntil =
    fails >= OFFICE_LOGIN_FAIL_LIMIT ? new Date(now + OFFICE_LOGIN_LOCK_MS).toISOString() : current.lockedUntil
  return {
    clients: {
      ...pruneOfficeLoginGuard(book, now).clients,
      [key]: {
        fails,
        lockedUntil,
        lastAt: new Date(now).toISOString(),
      },
    },
  }
}

export function recordOfficeLoginSuccess(book: OfficeLoginGuard, key: string): OfficeLoginGuard {
  const clients = { ...book.clients }
  delete clients[key]
  return { clients }
}

export function pruneOfficeLoginGuard(book: OfficeLoginGuard, now: number): OfficeLoginGuard {
  const clients: Record<string, OfficeLoginClient> = {}
  for (const [key, client] of Object.entries(book.clients)) {
    const last = Date.parse(client.lastAt)
    const locked = Date.parse(client.lockedUntil)
    const keepLock = Number.isFinite(locked) && locked > now
    const keepRecent = Number.isFinite(last) && now - last < OFFICE_LOGIN_LOCK_MS
    if (keepLock || keepRecent) clients[key] = client
  }
  return { clients }
}

function freshClient(client: OfficeLoginClient | undefined, now: number): OfficeLoginClient {
  if (!client) return { fails: 0, lockedUntil: "", lastAt: "" }
  if (officeLoginLocked({ clients: { current: client } }, "current", now)) return client
  const locked = Date.parse(client.lockedUntil)
  if (Number.isFinite(locked) && locked <= now) return { fails: 0, lockedUntil: "", lastAt: client.lastAt }
  return client
}

function readClient(value: unknown): OfficeLoginClient | null {
  if (!value || typeof value !== "object") return null
  const row = value as Partial<OfficeLoginClient>
  if (typeof row.fails !== "number" || !Number.isFinite(row.fails) || row.fails < 0) return null
  if (typeof row.lockedUntil !== "string" || typeof row.lastAt !== "string") return null
  return { fails: Math.floor(row.fails), lockedUntil: row.lockedUntil, lastAt: row.lastAt }
}
