import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto"

export const WICHTIGE_TITLE = "Wichtige"
export const WICHTIGE_COOKIE = "finance_wichtige"
export const ELSTER_FILE_NAME = "broetli_2026_elster_14.11.2026_13.02.pfx"
export const ELSTER_STORE_NAME = "wichtige-elster.pfx"
export const VAULT_STORE_NAME = "wichtige-passwords.enc"

export type VaultEntry = {
  id: string
  service: string
  login: string
  password: string
  note: string
}

export function wichtigeKey(secret: string) {
  if (secret.length < 32) throw new Error("Wichtige secret is too short")
  return createHash("sha256").update(secret).digest()
}

export function packWichtige(plain: string, secret: string) {
  const iv = randomBytes(12)
  const cipher = createCipheriv("aes-256-gcm", wichtigeKey(secret), iv)
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()])
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64")
}

export function unpackWichtige(packed: string, secret: string) {
  const raw = Buffer.from(packed, "base64")
  const iv = raw.subarray(0, 12)
  const tag = raw.subarray(12, 28)
  const body = raw.subarray(28)
  const decipher = createDecipheriv("aes-256-gcm", wichtigeKey(secret), iv)
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(body), decipher.final()]).toString("utf8")
}

export function parseVault(value: unknown): VaultEntry[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return []
    const row = item as Record<string, unknown>
    const id = clean(row.id, 80)
    const service = clean(row.service, 120)
    if (!id || !service) return []
    return [{
      id,
      service,
      login: clean(row.login, 200),
      password: typeof row.password === "string" ? row.password.slice(0, 400) : "",
      note: clean(row.note, 400),
    }]
  })
}

export function addVaultEntry(rows: VaultEntry[], input: Partial<VaultEntry> & { id: string }) {
  const service = clean(input.service, 120)
  const id = clean(input.id, 80)
  if (!id || !service) return rows
  if (rows.some((row) => row.id === id)) return rows
  return [...rows, {
    id,
    service,
    login: clean(input.login, 200),
    password: typeof input.password === "string" ? input.password.slice(0, 400) : "",
    note: clean(input.note, 400),
  }]
}

export function updateVaultEntry(rows: VaultEntry[], id: string, patch: Partial<VaultEntry>) {
  return rows.map((row) => {
    if (row.id !== id) return row
    const service = patch.service === undefined ? row.service : clean(patch.service, 120)
    if (!service) return row
    return {
      ...row,
      service,
      login: patch.login === undefined ? row.login : clean(patch.login, 200),
      password: patch.password === undefined ? row.password : String(patch.password).slice(0, 400),
      note: patch.note === undefined ? row.note : clean(patch.note, 400),
    }
  })
}

export function removeVaultEntry(rows: VaultEntry[], id: string) {
  return rows.filter((row) => row.id !== id)
}

function clean(value: unknown, max: number) {
  if (typeof value !== "string") return ""
  return value.trim().slice(0, max)
}
