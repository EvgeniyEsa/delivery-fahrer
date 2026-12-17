import { scryptSync, timingSafeEqual } from "node:crypto"

const COOKIE = "finance_report"
const MAX_AGE_MS = 12 * 60 * 60 * 1000

export function financeReportPasswordOk(password: string, salt: string, hash: string) {
  if (!password || !salt || !hash) return false
  let expected: Buffer
  try {
    expected = Buffer.from(hash, "base64url")
  } catch {
    return false
  }
  const actual = scryptSync(password, salt, 32)
  if (actual.length !== expected.length || expected.length === 0) return false
  return timingSafeEqual(actual, expected)
}

export function financeGateConfig() {
  return {
    salt: process.env.FINANCE_REPORT_SALT ?? "",
    hash: process.env.FINANCE_REPORT_HASH ?? "",
  }
}

export async function signFinanceGate(secret: string, now = Date.now()) {
  if (secret.length < 32) return null
  const body = bytesToBase64Url(new TextEncoder().encode(JSON.stringify({ role: "finance", exp: now + MAX_AGE_MS })))
  return `${body}.${await sign(secret, body)}`
}

export async function readFinanceGate(token: string | undefined, secret: string, now = Date.now()) {
  if (!token || secret.length < 32) return false
  const dot = token.indexOf(".")
  if (dot <= 0 || dot !== token.lastIndexOf(".")) return false
  const body = token.slice(0, dot)
  const signature = token.slice(dot + 1)
  if (signature !== (await sign(secret, body))) return false
  try {
    const parsed: unknown = JSON.parse(new TextDecoder().decode(base64UrlToBytes(body)))
    if (!parsed || typeof parsed !== "object") return false
    const record = parsed as { role?: string; exp?: number }
    return record.role === "finance" && typeof record.exp === "number" && record.exp > now
  } catch {
    return false
  }
}

export const FINANCE_COOKIE = COOKIE
export const FINANCE_COOKIE_SECONDS = MAX_AGE_MS / 1000

async function sign(secret: string, payload: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  )
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload))
  return bytesToBase64Url(new Uint8Array(signature))
}

function bytesToBase64Url(bytes: Uint8Array) {
  let binary = ""
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "")
}

function base64UrlToBytes(value: string) {
  const base64 = value.replaceAll("-", "+").replaceAll("_", "/")
  const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), "=")
  const binary = atob(padded)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}
