import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"

import { readStoredText, writeDataText } from "@/lib/stored-json"
import { localDataDir, localDataPath } from "./local-data-dir.ts"

const FILE = localDataPath("printen-access.json")
const OBJECT = "printen-access.json"

export type PrintenAccess = {
  name: string
  login: string
  salt: string
  hash: string
  password: string
  updatedAt: string
}

export async function readPrintenAccess() {
  const [local, remote] = await Promise.all([readLocal(), readRemote()])
  if (!local) return remote
  if (!remote) return local
  return remote.updatedAt > local.updatedAt ? remote : local
}

export async function verifyPrintenLogin(login: string, password: string) {
  const record = await readPrintenAccess()
  if (!record || !password) return null
  if (normalize(login) !== record.login) return null
  return verifyPassword(password, record.salt, record.hash) ? record : null
}

export async function savePrintenAccess(input: { name: string; login: string; password: string }) {
  const name = input.name.trim()
  const login = normalize(input.login)
  const password = input.password
  if (!name || !login || password.length < 8) return { ok: false as const }
  const { salt, hash } = hashPassword(password)
  const record: PrintenAccess = {
    name,
    login,
    salt,
    hash,
    password,
    updatedAt: new Date().toISOString(),
  }
  const saved = await writeStore(record)
  return saved ? { ok: true as const, record } : { ok: false as const }
}

function normalize(value: string) {
  return value.trim().toLocaleLowerCase("ru")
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

async function readLocal(): Promise<PrintenAccess | null> {
  try {
    return parseAccess(JSON.parse(await readFile(FILE, "utf8")))
  } catch {
    return null
  }
}

async function readRemote(): Promise<PrintenAccess | null> {
  try {
    const text = await readStoredText(OBJECT)
    return text ? parseAccess(JSON.parse(text)) : null
  } catch {
    return null
  }
}

async function writeStore(record: PrintenAccess) {
  const body = `${JSON.stringify(record, null, 2)}\n`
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

function parseAccess(value: unknown): PrintenAccess | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null
  const record = value as Partial<PrintenAccess>
  if (typeof record.name !== "string" || typeof record.login !== "string") return null
  if (typeof record.salt !== "string" || typeof record.hash !== "string") return null
  if (!record.name.trim() || !record.login.trim() || !record.salt || !record.hash) return null
  return {
    name: record.name.trim(),
    login: record.login.trim().toLocaleLowerCase("ru"),
    salt: record.salt,
    hash: record.hash,
    password: typeof record.password === "string" ? record.password : "",
    updatedAt: typeof record.updatedAt === "string" ? record.updatedAt : "",
  }
}
