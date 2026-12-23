import { createHash, randomBytes } from "node:crypto"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"

import { saveB2bPassword, listB2bPasswords } from "@/lib/b2b-passwords"
import { MAILBOX_MISSING, sendTextMail } from "@/lib/mail"
import { officePasswordProblem } from "@/lib/office-password"
import {
  normalizeOfficeLogin,
  officeHasPassword,
  officePasswordHash,
  officePasswordMatches,
  readOfficeAuth,
  writeOfficeAuth,
} from "@/lib/office-store"
import { customerOrigin } from "@/lib/public-origin"
import { readStoredText, writeDataText } from "@/lib/stored-json"
import { localDataDir, localDataPath } from "./local-data-dir.ts"

const FILE = localDataPath("password-resets.json")
const OBJECT = "password-resets.json"
const MINUTES = 30

export type ResetKind = "office" | "b2b"

type ResetRow = {
  kind: ResetKind
  login: string
  subscriberId: string
  tokenHash: string
  createdAt: string
  expiresAt: string
}

type Store = { rows: ResetRow[] }

export async function requestPasswordReset(kind: ResetKind, loginRaw: string) {
  const login = normalizeOfficeLogin(loginRaw)
  if (!login) return { ok: false as const, error: "email" as const }
  if (!mailboxReady()) return { ok: false as const, error: "mailbox" as const }

  const target = await resolveTarget(kind, login)
  if (!target) return { ok: false as const, error: "unknown" as const }

  const store = await readStore()
  const now = Date.now()
  const token = randomBytes(32).toString("base64url")
  const createdAt = new Date(now).toISOString()
  const expiresAt = new Date(now + MINUTES * 60_000).toISOString()
  store.rows = store.rows.filter((row) => !(row.kind === target.kind && sameLogin(row.login, login)))
  store.rows.push({
    kind: target.kind,
    login,
    subscriberId: target.subscriberId,
    tokenHash: hashToken(token),
    createdAt,
    expiresAt,
  })
  if (!(await writeStore(store))) return { ok: false as const, error: "save" as const }

  const origin = await customerOrigin()
  const pathName = target.kind === "office" ? "/office/reset" : "/order/reset"
  const url = `${origin}${pathName}?token=${encodeURIComponent(token)}`
  const letter = target.kind === "office" ? officeLetter(url) : b2bLetter(url)
  const sent = await sendTextMail(login, letter.subject, letter.text)
  if (!sent.ok) {
    console.error("[password reset]", sent.error.replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, "[email]").slice(0, 240))
    store.rows = store.rows.filter((row) => row.tokenHash !== hashToken(token))
    await writeStore(store)
    return { ok: false as const, error: sent.error === MAILBOX_MISSING ? ("mailbox" as const) : ("send" as const) }
  }
  return { ok: true as const, sent: true as const }
}

export async function resetTokenIsLive(token: string) {
  return (await findRow(token)) != null
}

export async function applyPasswordReset(token: string, password: string, again: string) {
  if (password !== again) return { ok: false as const, error: "mismatch" as const }
  const found = await findRow(token)
  if (!found) return { ok: false as const, error: "link" as const }

  if (found.row.kind === "office") {
    if (officePasswordProblem(password)) return { ok: false as const, error: "rule" as const }
    const record = await readOfficeAuth()
    if (!record || !officeHasPassword(record) || !sameLogin(record.login, found.row.login)) {
      return { ok: false as const, error: "link" as const }
    }
    if (officePasswordMatches(record, password)) return { ok: false as const, error: "same" as const }
    await writeOfficeAuth({
      ...record,
      ...officePasswordHash(password),
      passwordSetAt: new Date().toISOString(),
    })
  } else if (password.length < 8) {
    return { ok: false as const, error: "short" as const }
  } else {
    const saved = await saveB2bPassword({
      subscriberId: found.row.subscriberId,
      login: found.row.login,
      password,
    })
    if (!saved.ok) return { ok: false as const, error: "save" as const }
  }

  const store = await readStore()
  store.rows = store.rows.filter((row) => row.tokenHash !== found.row.tokenHash)
  await writeStore(store)
  return { ok: true as const }
}

async function resolveTarget(kind: ResetKind, login: string) {
  const office = await officeTarget(login)
  if (kind === "office") return office
  return (await b2bTarget(login)) ?? office
}

async function officeTarget(login: string) {
  const record = await readOfficeAuth()
  if (!record || !officeHasPassword(record) || !sameLogin(record.login, login)) return null
  return { kind: "office" as const, subscriberId: "" }
}

async function b2bTarget(login: string) {
  const store = await listB2bPasswords()
  const record = Object.values(store).find((item) => sameLogin(item.login, login))
  if (!record) return null
  return { kind: "b2b" as const, subscriberId: record.subscriberId }
}

function sameLogin(left: string, right: string) {
  return left.trim().toLowerCase() === right.trim().toLowerCase()
}

async function findRow(token: string) {
  if (!/^[A-Za-z0-9_-]{20,200}$/.test(token)) return null
  const store = await readStore()
  const tokenHash = hashToken(token)
  const now = Date.now()
  const row = store.rows.find((item) => item.tokenHash === tokenHash && Date.parse(item.expiresAt) > now)
  return row ? { row } : null
}

function mailboxReady() {
  const port = Number(process.env.SMTP_PORT || "465")
  return Boolean(process.env.SMTP_HOST?.trim() && process.env.SMTP_USER?.trim() && process.env.SMTP_PASSWORD && Number.isInteger(port))
}

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("base64url")
}

function officeLetter(url: string) {
  return {
    subject: "Neues Passwort für die Brötli-Verwaltung",
    text: [
      "Guten Tag,",
      "",
      "über diesen Link legen Sie ein neues Passwort für die Verwaltung fest. Er gilt 30 Minuten und nur einmal.",
      "",
      url,
      "",
      "Wenn Sie das nicht angefordert haben, müssen Sie nichts tun.",
      "",
      "Brötli",
    ].join("\n"),
  }
}

function b2bLetter(url: string) {
  return {
    subject: "Neues Passwort für Brötli",
    text: [
      "Guten Tag,",
      "",
      "über diesen Link legen Sie ein neues Passwort fest. Er gilt 30 Minuten und nur einmal.",
      "",
      url,
      "",
      "Wenn Sie das nicht angefordert haben, müssen Sie nichts tun.",
      "",
      "Brötli",
      "info@broetli.com",
    ].join("\n"),
  }
}

async function readStore(): Promise<Store> {
  const [localText, remoteText] = await Promise.all([readLocalText(), readStoredText(OBJECT)])
  const rows = [...parseStore(remoteText).rows, ...parseStore(localText).rows]
  const now = Date.now()
  const byHash = new Map<string, ResetRow>()
  for (const row of rows) {
    if (Date.parse(row.expiresAt) <= now) continue
    const current = byHash.get(row.tokenHash)
    if (!current || row.createdAt > current.createdAt) byHash.set(row.tokenHash, row)
  }
  return { rows: [...byHash.values()].slice(-200) }
}

async function writeStore(store: Store) {
  const body = `${JSON.stringify({ rows: store.rows.slice(-200) }, null, 2)}\n`
  let localOk = false
  try {
    await mkdir(path.dirname(FILE), { recursive: true })
    await writeFile(FILE, body)
    localOk = true
  } catch {
    localOk = false
  }
  const remoteOk = await writeDataText(OBJECT, body)
  return remoteOk || localOk
}

async function readLocalText() {
  try {
    return await readFile(FILE, "utf8")
  } catch {
    return null
  }
}

function parseStore(text: string | null): Store {
  if (!text) return { rows: [] }
  try {
    const parsed = JSON.parse(text) as { rows?: unknown }
    if (!Array.isArray(parsed.rows)) return { rows: [] }
    return {
      rows: parsed.rows.flatMap((item) => {
        if (!item || typeof item !== "object") return []
        const row = item as Partial<ResetRow>
        if (row.kind !== "office" && row.kind !== "b2b") return []
        if (typeof row.login !== "string" || typeof row.tokenHash !== "string") return []
        if (typeof row.createdAt !== "string" || typeof row.expiresAt !== "string") return []
        return [
          {
            kind: row.kind,
            login: row.login,
            subscriberId: typeof row.subscriberId === "string" ? row.subscriberId : "",
            tokenHash: row.tokenHash,
            createdAt: row.createdAt,
            expiresAt: row.expiresAt,
          },
        ]
      }),
    }
  } catch {
    return { rows: [] }
  }
}
