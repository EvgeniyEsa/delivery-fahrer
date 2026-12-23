"use server"

import { revalidatePath } from "next/cache"

import { requireOfficeSession } from "@/lib/office-session"
import { parseBankStatementText, statementTotals } from "@/lib/profit-bank"
import { textFromProfitUpload } from "@/lib/profit-invoice-file"
import { saveBankStatement, savePurchaseInvoice, saveReceiptDocument } from "@/lib/profit-store"

const MAX_BYTES = 8 * 1024 * 1024

async function fileBytes(formData: FormData, key: string) {
  const file = formData.get(key)
  if (!(file instanceof File) || file.size < 5 || file.size > MAX_BYTES) return null
  return { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) }
}

export async function uploadProfitInvoice(_previous: unknown, formData: FormData) {
  await requireOfficeSession()
  const file = await fileBytes(formData, "invoice")
  if (!file) return { ok: false as const, error: "Нужен PDF или фото накладной не больше 8 МБ." }
  try {
    const text = await textFromProfitUpload(file.name, file.bytes)
    const saved = await savePurchaseInvoice({ bytes: file.bytes, fileName: file.name, text })
    revalidatePath("/profit")
    return saved
  } catch {
    return { ok: false as const, error: "Накладная не прочитана." }
  }
}

export async function uploadProfitReceipt(_previous: unknown, formData: FormData) {
  await requireOfficeSession()
  const file = await fileBytes(formData, "receipt")
  if (!file) return { ok: false as const, error: "Нужен файл чека не больше 8 МБ." }
  const kind = String(formData.get("kind") ?? "expense-receipt")
  const date = String(formData.get("date") ?? "")
  const amount = Number(String(formData.get("amount") ?? "").replace(",", "."))
  const saved = await saveReceiptDocument({
    bytes: file.bytes,
    fileName: file.name,
    kind: kind === "fuel-receipt" ? "fuel-receipt" : "expense-receipt",
    date,
    amount,
    number: String(formData.get("number") ?? ""),
    counterparty: String(formData.get("counterparty") ?? ""),
  })
  revalidatePath("/profit")
  return saved
}

export async function uploadProfitStatement(_previous: unknown, formData: FormData) {
  await requireOfficeSession()
  const file = await fileBytes(formData, "statement")
  if (!file) return { ok: false as const, error: "Нужен файл выписки не больше 8 МБ." }
  const text = new TextDecoder().decode(file.bytes)
  const periodFrom = String(formData.get("periodFrom") ?? "")
  const periodTo = String(formData.get("periodTo") ?? "")
  const lines = parseBankStatementText(text, "pending")
  const totals = statementTotals(lines)
  const saved = await saveBankStatement({
    bytes: file.bytes,
    fileName: file.name,
    bank: String(formData.get("bank") ?? "Bank"),
    account: String(formData.get("account") ?? ""),
    periodFrom,
    periodTo,
    lines,
    inflow: totals.inflow,
    outflow: totals.outflow,
  })
  revalidatePath("/profit")
  return saved
}
