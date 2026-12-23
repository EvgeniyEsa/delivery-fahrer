"use server"

import { revalidatePath } from "next/cache"

import { loadPurchaseLinks, savePurchaseLinks } from "@/lib/purchase-links-file"
import {
  addPurchaseLink,
  PURCHASE_KINDS,
  removePurchaseLink,
  updatePurchaseLink,
  type PurchaseKind,
} from "@/lib/purchase-links"
import { requireOfficeSession } from "@/lib/office-session"

function cleanKind(value: unknown): PurchaseKind | null {
  return PURCHASE_KINDS.some((item) => item.id === value) ? (value as PurchaseKind) : null
}

export async function addOfficePurchaseLink(input: {
  title: string
  kind: string
  shop: string
  url: string
  note: string
}) {
  await requireOfficeSession()
  const kind = cleanKind(input.kind)
  if (!kind) return { ok: false as const }
  const next = addPurchaseLink(await loadPurchaseLinks(), {
    id: `link-${Date.now().toString(36)}`,
    title: input.title.slice(0, 200),
    kind,
    shop: input.shop.slice(0, 80),
    url: input.url.slice(0, 500),
    note: input.note.slice(0, 400),
  })
  const saved = await savePurchaseLinks(next)
  revalidatePath("/links")
  return { ok: saved, book: next }
}

export async function updateOfficePurchaseLink(
  id: string,
  patch: { title?: string; kind?: string; shop?: string; url?: string; note?: string },
) {
  await requireOfficeSession()
  const kind = patch.kind == null ? undefined : cleanKind(patch.kind)
  if (patch.kind != null && !kind) return { ok: false as const }
  const next = updatePurchaseLink(await loadPurchaseLinks(), id, {
    title: patch.title,
    kind: kind ?? undefined,
    shop: patch.shop,
    url: patch.url,
    note: patch.note,
  })
  const saved = await savePurchaseLinks(next)
  revalidatePath("/links")
  return { ok: saved, book: next }
}

export async function removeOfficePurchaseLink(id: string) {
  await requireOfficeSession()
  const next = removePurchaseLink(await loadPurchaseLinks(), id)
  const saved = await savePurchaseLinks(next)
  revalidatePath("/links")
  return { ok: saved, book: next }
}
