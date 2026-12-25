import { readFile } from "node:fs/promises"

import { createClient } from "@supabase/supabase-js"
import { localDataPath } from "./local-data-dir.ts"

const BUCKET = "app-data"

function client() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !key) return null
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

export async function readDataText(name: string) {
  try {
    return await readFile(localDataPath(name), "utf8")
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error
  }

  const supabase = client()
  if (!supabase) {
    const missing = new Error("data file is not on this machine") as NodeJS.ErrnoException
    missing.code = "ENOENT"
    throw missing
  }

  const { data, error } = await supabase.storage.from(BUCKET).download(name)
  if (error || !data) {
    const missing = new Error(error?.message || "data file is not on this machine") as NodeJS.ErrnoException
    missing.code = "ENOENT"
    throw missing
  }
  return data.text()
}

export async function listStoredNames(prefix: string) {
  const supabase = client()
  if (!supabase) return []
  const { data } = await supabase.storage.from(BUCKET).list(prefix, {
    limit: 100,
    sortBy: { column: "name", order: "desc" },
  })
  return (data ?? []).flatMap((item) => (item.name ? [item.name] : []))
}

export async function readStoredBytes(name: string) {
  const supabase = client()
  if (!supabase) return null
  const { data, error } = await supabase.storage.from(BUCKET).download(name)
  if (error || !data) return null
  return new Uint8Array(await data.arrayBuffer())
}

export async function deleteStoredBytes(name: string) {
  const supabase = client()
  if (!supabase) return false
  const { error } = await supabase.storage.from(BUCKET).remove([name])
  return !error
}

export async function writeStoredBytes(name: string, bytes: Uint8Array, contentType: string) {
  const supabase = client()
  if (!supabase) return false
  const { error } = await supabase.storage.from(BUCKET).upload(name, Buffer.from(bytes), {
    contentType,
    upsert: true,
  })
  return !error
}

export async function writeDataText(name: string, body: string) {
  const supabase = client()
  if (!supabase) return false
  const { error } = await supabase.storage.from(BUCKET).upload(name, Buffer.from(body), {
    contentType: "application/json",
    upsert: true,
  })
  return !error
}

export async function readStoredText(name: string) {
  const supabase = client()
  if (!supabase) return null
  const { data, error } = await supabase.storage.from(BUCKET).download(name)
  if (error || !data) return null
  return data.text()
}
