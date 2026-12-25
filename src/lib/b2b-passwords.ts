import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"

import { normalizeCabinetLogin } from "@/lib/cabinet-login"
import { hasB2bSession } from "@/lib/b2b-session"
import { hasOfficeSession } from "@/lib/office-session"
import { readStoredText, writeDataText } from "@/lib/stored-json"
import { localDataDir, localDataPath } from "./local-data-dir.ts"

const FILE = localDataPath("b2b-passwords.json")
const OBJECT = "b2b-passwords.json"

export type B2bPasswordRecord = {
  subscriberId: string
  login: string
  salt: string
  hash: string
  password: string
  createdAt: string
  updatedAt: string
}

type Store = Record<string, B2bPasswordRecord>

export async function listB2bPasswords() {
  return readStore()
}

export async function b2bPasswordFor(subscriberId: string) {
  const store = await readStore()
  return store[subscriberId] ?? null
}

export async function portalSessionMatches(subscriberId: string) {
  const record = await b2bPasswordFor(subscriberId)
  if (!record) return true
  if (await hasB2bSession(subscriberId)) return true
  return hasOfficeSession()
}

export async function saveB2bPassword(input: {
  subscriberId: string
  login: string
  password: string
}) {
  const login = normalizeLogin(input.login, input.subscriberId)
  if (!login) return { ok: false as const, error: "Укажите почту или имя для входа." }
  const password = input.password
  const store = await readStore()
  const current = store[input.subscriberId]
  if (!password && !current) {
    return { ok: false as const, error: "Придумайте пароль. Минимум 8 знаков." }
  }
  if (password && password.length < 8) {
    return { ok: false as const, error: "Пароль должен быть не короче 8 знаков." }
  }
  const duplicate = Object.values(store).find(
    (record) => record.subscriberId !== input.subscriberId && record.login === login,
  )
  if (duplicate) return { ok: false as const, error: "Этот вход уже используется для другого клиента." }

  const next = password
    ? { ...hashPassword(password), password }
    : { salt: current?.salt ?? "", hash: current?.hash ?? "", password: current?.password ?? "" }
  store[input.subscriberId] = {
    subscriberId: input.subscriberId,
    login,
    salt: next.salt,
    hash: next.hash,
    password: next.password,
    createdAt: current?.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }
  const written = await writeStore(store)
  if (!written) return { ok: false as const, error: "Не удалось сохранить пароль." }
  return { ok: true as const, login, passwordSet: Boolean(password || current) }
}

export async function clearB2bPassword(subscriberId: string) {
  const store = await readStore()
  delete store[subscriberId]
  const written = await writeStore(store)
  if (!written) return { ok: false as const, error: "Не удалось убрать пароль." }
  return { ok: true as const }
}

export async function verifyB2bLogin(login: string, password: string) {
  const normalized = normalizeLogin(login)
  if (!normalized || !password) return null
  const store = await readStore()
  const record = Object.values(store).find((item) => item.login === normalized)
  if (!record) return null
  return verifyPassword(password, record.salt, record.hash) ? record : null
}

function normalizeLogin(value: string, _subscriberId = "") {
  return normalizeCabinetLogin(value)
}

function hashPassword(password: string) {
  const salt = randomBytes(16).toString("base64url")
  const hash = scryptSync(password, salt, 32).toString("base64url")
  return { salt, hash }
}

function verifyPassword(password: string, salt: string, hash: string) {
  const actual = scryptSync(password, salt, 32)
  const expected = Buffer.from(hash, "base64url")
  if (actual.length !== expected.length) return false
  return timingSafeEqual(actual, expected)
}

async function readStore(): Promise<Store> {
  const [localText, remoteText] = await Promise.all([readLocalText(), readStoredText(OBJECT)])
  return mergeStores(parseStore(localText), parseStore(remoteText))
}

function mergeStores(local: Store, remote: Store) {
  const merged: Store = { ...remote }
  for (const [subscriberId, record] of Object.entries(local)) {
    const current = merged[subscriberId]
    if (!current || record.updatedAt >= current.updatedAt) merged[subscriberId] = record
  }
  return merged
}

function parseStore(text: string | null): Store {
  if (!text) return {}
  try {
    const parsed = JSON.parse(text) as unknown
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {}
    return Object.fromEntries(
      Object.entries(parsed).flatMap(([subscriberId, value]) => {
        if (!value || typeof value !== "object") return []
        const record = value as Partial<B2bPasswordRecord>
        const login = typeof record.login === "string" ? record.login : ""
        const salt = typeof record.salt === "string" ? record.salt : ""
        const hash = typeof record.hash === "string" ? record.hash : ""
        const password = typeof record.password === "string" ? record.password : ""
        const updatedAt = typeof record.updatedAt === "string" ? record.updatedAt : ""
        const createdAt =
          typeof record.createdAt === "string" && record.createdAt ? record.createdAt : updatedAt
        if (!login || !salt || !hash) return []
        return [[subscriberId, { subscriberId, login, salt, hash, password, createdAt, updatedAt }]]
      }),
    )
  } catch {
    return {}
  }
}

async function readLocalText() {
  try {
    return await readFile(FILE, "utf8")
  } catch {
    return null
  }
}

async function writeStore(store: Store) {
  const body = `${JSON.stringify(store, null, 2)}\n`
  let local = false
  try {
    await mkdir(path.dirname(FILE), { recursive: true })
    await writeFile(FILE, body)
    local = true
  } catch {
    local = false
  }
  const remote = await writeDataText(OBJECT, body)
  if (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_SERVICE_ROLE_KEY) return remote
  return local || remote
}
