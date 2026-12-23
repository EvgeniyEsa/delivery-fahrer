import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"

import { readStoredBytes, readStoredText, writeDataText, writeStoredBytes } from "@/lib/stored-json"
import {
  ELSTER_STORE_NAME,
  VAULT_STORE_NAME,
  packWichtige,
  parseVault,
  unpackWichtige,
  type VaultEntry,
} from "@/lib/wichtige"
import { localDataDir, localDataPath } from "./local-data-dir.ts"

const ELSTER_FILE = localDataPath(ELSTER_STORE_NAME)
const VAULT_FILE = localDataPath(VAULT_STORE_NAME)

export async function readElsterCertificate() {
  try {
    return new Uint8Array(await readFile(ELSTER_FILE))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error
  }
  return readStoredBytes(ELSTER_STORE_NAME)
}

export async function saveElsterCertificate(bytes: Uint8Array) {
  let localOk = false
  try {
    await mkdir(path.dirname(ELSTER_FILE), { recursive: true })
    await writeFile(ELSTER_FILE, bytes)
    localOk = true
  } catch {
    localOk = false
  }
  const remoteOk = await writeStoredBytes(ELSTER_STORE_NAME, bytes, "application/x-pkcs12")
  return localOk || remoteOk
}

export async function listVaultEntries(secret: string): Promise<VaultEntry[]> {
  const packed = await readVaultPacked()
  if (!packed) return []
  try {
    return parseVault(JSON.parse(unpackWichtige(packed, secret)))
  } catch {
    return []
  }
}

export async function saveVaultEntries(rows: VaultEntry[], secret: string) {
  const packed = packWichtige(`${JSON.stringify(rows)}\n`, secret)
  let localOk = false
  try {
    await mkdir(path.dirname(VAULT_FILE), { recursive: true })
    await writeFile(VAULT_FILE, packed)
    localOk = true
  } catch {
    localOk = false
  }
  const remoteOk = await writeDataText(VAULT_STORE_NAME, packed)
  return localOk || remoteOk
}

async function readVaultPacked() {
  try {
    return await readFile(VAULT_FILE, "utf8")
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error
  }
  return readStoredText(VAULT_STORE_NAME)
}
