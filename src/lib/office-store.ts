import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"

import { readStoredText, writeDataText } from "@/lib/stored-json"
import { localDataDir, localDataPath } from "./local-data-dir.ts"

const FILE = localDataPath("office-auth.json")
const OBJECT = "office-auth.json"

export type OfficePasskey = {
  id: string
  publicKey: string
  counter: number
  transports?: string[]
}

export type OfficeAuthRecord = {
  totpSecret: string
  totpConfirmed: boolean
  login: string
  passwordSalt: string
  passwordHash: string
  passwordSetAt: string
  passkeys: OfficePasskey[]
}

export function officeIsProtected(record: OfficeAuthRecord | null) {
  return record?.totpConfirmed === true
}

export function officeHasPassword(record: OfficeAuthRecord | null) {
  return Boolean(record?.login && record.passwordSalt && record.passwordHash)
}

export function officePasswordMatches(record: OfficeAuthRecord, password: string) {
  if (!officeHasPassword(record) || !password) return false
  const actual = scryptSync(password, record.passwordSalt, 32)
  const expected = Buffer.from(record.passwordHash, "base64url")
  if (actual.length !== expected.length) return false
  return timingSafeEqual(actual, expected)
}

export function officePasswordHash(password: string) {
  const passwordSalt = randomBytes(16).toString("base64url")
  const passwordHash = scryptSync(password, passwordSalt, 32).toString("base64url")
  return { passwordSalt, passwordHash }
}

export function normalizeOfficeLogin(value: string) {
  const login = value.trim().toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(login)) return ""
  return login
}

export async function readOfficeAuth(): Promise<OfficeAuthRecord | null> {
  const local = await readLocal()
  const remote = await readRemote()
  // A confirmed record is the one already in Google Authenticator.
  // An unconfirmed file on a fresh server must not replace it.
  if (local?.totpConfirmed && remote?.totpConfirmed) return mergeAuth(local, remote)
  if (local?.totpConfirmed && officeHasPassword(local)) return local
  return remote ?? local
}

function mergeAuth(local: OfficeAuthRecord, remote: OfficeAuthRecord): OfficeAuthRecord {
  const password = local.passwordHash ? local : remote
  const passkeys = [...local.passkeys]
  for (const passkey of remote.passkeys) {
    if (!passkeys.some((item) => item.id === passkey.id)) passkeys.push(passkey)
  }
  return {
    ...local,
    login: password.login || remote.login,
    passwordSalt: password.passwordSalt,
    passwordHash: password.passwordHash,
    passwordSetAt: password.passwordSetAt,
    passkeys,
  }
}

export async function writeOfficeAuth(record: OfficeAuthRecord) {
  const body = `${JSON.stringify(record, null, 2)}\n`
  try {
    await mkdir(path.dirname(FILE), { recursive: true })
    await writeFile(FILE, body)
  } catch {
    // The cloud disk does not keep this file. The shared copy does.
  }
  const saved = await writeDataText(OBJECT, body)
  if (!saved) throw new Error("office auth was not saved")
}

function parseOfficeAuth(parsed: unknown): OfficeAuthRecord | null {
  if (!parsed || typeof parsed !== "object") return null
  const record = parsed as Partial<OfficeAuthRecord>
  if (typeof record.totpSecret !== "string" || !record.totpSecret) return null
  return {
    totpSecret: record.totpSecret,
    totpConfirmed: record.totpConfirmed === true,
    login: typeof record.login === "string" ? record.login : "",
    passwordSalt: typeof record.passwordSalt === "string" ? record.passwordSalt : "",
    passwordHash: typeof record.passwordHash === "string" ? record.passwordHash : "",
    passwordSetAt: typeof record.passwordSetAt === "string" ? record.passwordSetAt : "",
    passkeys: parsePasskeys(record.passkeys),
  }
}

function parsePasskeys(value: unknown): OfficePasskey[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return []
    const passkey = item as Partial<OfficePasskey>
    if (typeof passkey.id !== "string" || typeof passkey.publicKey !== "string") return []
    if (typeof passkey.counter !== "number" || !Number.isFinite(passkey.counter)) return []
    const transports = Array.isArray(passkey.transports)
      ? passkey.transports.filter((transport): transport is string => typeof transport === "string")
      : undefined
    return [{ id: passkey.id, publicKey: passkey.publicKey, counter: passkey.counter, transports }]
  })
}

async function readLocal() {
  try {
    return parseOfficeAuth(JSON.parse(await readFile(FILE, "utf8")))
  } catch {
    return null
  }
}

async function readRemote() {
  try {
    const text = await readStoredText(OBJECT)
    if (!text) return null
    return parseOfficeAuth(JSON.parse(text))
  } catch {
    return null
  }
}
