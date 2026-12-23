import { randomBytes } from "node:crypto"
import { readFile, writeFile } from "node:fs/promises"
import path from "node:path"

import { bakeryFromArticles } from "./product-article.ts"
import { readStoredText, writeDataText } from "./stored-json.ts"
import { localDataDir, localDataPath } from "./local-data-dir.ts"

const FILE = localDataPath("b2b-portals.json")
const OBJECT = "b2b-portals.json"

export type PortalBakery = "Heidbüchel" | "Kockartz" | "Moss"

export type B2bPortal = {
  token: string
  subscriberId: string
  bakery: PortalBakery
}

const BAKERIES: PortalBakery[] = ["Heidbüchel", "Moss", "Kockartz"]

export function isPortalBakery(value: string): value is PortalBakery {
  return BAKERIES.includes(value as PortalBakery)
}

export function portalBakeryFromCard(input: {
  products: Array<{ article?: string }>
  comment: string
}): "" | PortalBakery {
  const fromArticles = bakeryFromArticles(input.products)
  if (isPortalBakery(fromArticles)) return fromArticles
  const found = BAKERIES.filter((bakery) => input.comment.includes(bakery))
  return found.length === 1 ? found[0] : ""
}

export function chosenPortalBakery(
  value: string,
  card: { products: Array<{ article?: string }>; comment: string },
): "" | PortalBakery {
  if (isPortalBakery(value)) return value
  return portalBakeryFromCard(card)
}

export function parseB2bPortals(parsed: unknown): B2bPortal[] {
  if (!Array.isArray(parsed)) return []
  return parsed.flatMap((item) => {
    if (!item || typeof item !== "object") return []
    const portal = item as Partial<B2bPortal>
    const token = typeof portal.token === "string" ? portal.token.trim() : ""
    const subscriberId = typeof portal.subscriberId === "string" ? portal.subscriberId.trim() : ""
    const bakery = typeof portal.bakery === "string" && isPortalBakery(portal.bakery) ? portal.bakery : ""
    if (!token || !subscriberId || !bakery) return []
    return [{ token, subscriberId, bakery }]
  })
}

export function mergeB2bPortals(local: B2bPortal[], remote: B2bPortal[]) {
  const byId = new Map<string, B2bPortal>()
  for (const portal of remote) byId.set(portal.subscriberId, portal)
  for (const portal of local) {
    if (!byId.has(portal.subscriberId)) byId.set(portal.subscriberId, portal)
  }
  return [...byId.values()]
}

export function withB2bPortal(
  portals: B2bPortal[],
  subscriberId: string,
  bakery: PortalBakery,
  token: string,
) {
  const current = portals.find((portal) => portal.subscriberId === subscriberId)
  if (current) return { portals, portal: current, created: false }
  const portal = { token, subscriberId, bakery }
  return { portals: [...portals, portal], portal, created: true }
}

export async function ensureB2bPortal(subscriberId: string, bakery: PortalBakery) {
  const loaded = await loadPortalsForWrite()
  if (!loaded) return { ok: false as const, error: "Не удалось прочитать страницы заказа." }
  const existing = loaded.portals.find((portal) => portal.subscriberId === subscriberId)
  if (existing) return { ok: true as const, portal: existing, created: false }

  let token = newPortalToken()
  while (loaded.portals.some((portal) => portal.token === token)) token = newPortalToken()
  const next = withB2bPortal(loaded.portals, subscriberId, bakery, token)
  const written = await writePortals(next.portals, loaded.hadLocal)
  if (!written) return { ok: false as const, error: "Не удалось создать страницу заказа." }
  return { ok: true as const, portal: next.portal, created: true }
}

function newPortalToken() {
  return randomBytes(24).toString("base64url")
}

function parsePortalText(text: string | null) {
  if (!text) return []
  try {
    return parseB2bPortals(JSON.parse(text) as unknown)
  } catch {
    return []
  }
}

async function readLocalText() {
  try {
    return await readFile(FILE, "utf8")
  } catch {
    return null
  }
}

async function loadPortalsForWrite() {
  const [localText, remoteText] = await Promise.all([readLocalText(), readStoredText(OBJECT)])
  if (localText == null && remoteText == null) return null
  return {
    hadLocal: localText != null,
    portals: mergeB2bPortals(parsePortalText(localText), parsePortalText(remoteText)),
  }
}

async function writePortals(portals: B2bPortal[], hadLocal: boolean) {
  const body = `${JSON.stringify(portals, null, 2)}\n`
  let local = false
  if (hadLocal) {
    try {
      await writeFile(FILE, body)
      local = true
    } catch {
      local = false
    }
    if (!local) return false
  }
  const remote = await writeDataText(OBJECT, body)
  if (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_SERVICE_ROLE_KEY) return remote
  return local || remote
}
