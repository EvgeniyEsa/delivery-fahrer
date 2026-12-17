"use server"

import { refresh, revalidatePath } from "next/cache"

import { saveBakeryMailEmails, saveOneBakeryEmail } from "@/lib/bakery-order-mail"
import { parsePriceList } from "@/lib/bakery-price-parse"
import { isOrderBakery, writeBakeryPriceList } from "@/lib/bakery-prices"
import { invoiceRowsFromPdf } from "@/lib/printen-invoice-pdf"
import type { DriverBakery } from "@/lib/product-photos"
import type { PartnerInput } from "@/lib/partner-types"
import {
  createPartner as savePartner,
  reorderPartners as savePartnerOrder,
  updatePartner as savePartnerUpdate,
} from "@/lib/partners"
import { requireOfficeSession } from "@/lib/office-session"

function refreshBakery(ok: boolean) {
  if (!ok) return
  revalidatePath("/bakery")
  revalidatePath("/routes")
  refresh()
}

export async function createPartner(input: PartnerInput) {
  await requireOfficeSession()
  const result = await savePartner(input)
  refreshBakery(result.ok)
  return result
}

export async function updatePartner(id: string, input: PartnerInput) {
  await requireOfficeSession()
  const result = await savePartnerUpdate(id, input)
  refreshBakery(result.ok)
  return result
}

export async function reorderPartners(ids: string[]) {
  await requireOfficeSession()
  const result = await savePartnerOrder(ids)
  refreshBakery(result.ok)
  return result
}

export async function saveBakeryEmail(bakery: DriverBakery, email: string) {
  await requireOfficeSession()
  const result = await saveOneBakeryEmail(bakery, email)
  refreshBakery(result.ok)
  return result
}

export async function uploadBakeryPriceList(_previous: { ok: boolean; error?: string; count?: number } | null, formData: FormData) {
  await requireOfficeSession()
  const bakery = String(formData.get("bakery") ?? "")
  if (!isOrderBakery(bakery)) return { ok: false as const, error: "Выберите пекарню." }
  const file = formData.get("file")
  if (!(file instanceof File) || file.size === 0) return { ok: false as const, error: "Выберите файл прайса." }
  if (file.size > 8_000_000) return { ok: false as const, error: "Файл больше 8 МБ." }
  const bytes = new Uint8Array(await file.arrayBuffer())
  const lower = file.name.toLowerCase()
  let text = ""
  try {
    if (lower.endsWith(".pdf") || new TextDecoder().decode(bytes.subarray(0, 5)) === "%PDF-") {
      text = (await invoiceRowsFromPdf(bytes)).join("\n")
    } else if (lower.endsWith(".csv") || lower.endsWith(".txt") || lower.endsWith(".tsv")) {
      text = new TextDecoder("utf-8").decode(bytes)
    } else {
      return { ok: false as const, error: "Нужен PDF, CSV или текстовый файл." }
    }
  } catch {
    return { ok: false as const, error: "Файл прайса не прочитался." }
  }
  const rows = parsePriceList(text)
  if (rows.length === 0) return { ok: false as const, error: "В файле не нашлось строк с названием и ценой." }
  const saved = await writeBakeryPriceList(bakery, {
    uploadedAt: new Date().toISOString(),
    fileName: file.name.slice(0, 120),
    rows,
  })
  if (!saved) return { ok: false as const, error: "Не удалось сохранить прайс." }
  revalidatePath("/bakery")
  revalidatePath("/invoices")
  refresh()
  return { ok: true as const, count: rows.length }
}

export async function saveBakeryEmails(formData: FormData) {
  await requireOfficeSession()
  const emails = {
    Heidbüchel: String(formData.get("Heidbüchel") ?? ""),
    Kockartz: String(formData.get("Kockartz") ?? ""),
    Moss: String(formData.get("Moss") ?? ""),
  } satisfies Record<DriverBakery, string>
  const result = await saveBakeryMailEmails(emails)
  refreshBakery(result.ok)
  return result
}
