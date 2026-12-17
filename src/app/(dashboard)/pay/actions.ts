"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import { todayInBerlin } from "@/lib/delivery-date"
import { readDriverPay, writeDriverPay } from "@/lib/driver-pay"
import type { BonusKind } from "@/lib/driver-pay-math"
import { requireOfficeSession } from "@/lib/office-session"

export async function saveDriverRate(formData: FormData) {
  await requireOfficeSession()
  const raw = String(formData.get("hourlyRate") ?? "").trim()
  const pay = await readDriverPay()
  if (!raw) {
    pay.hourlyRate = null
  } else {
    const rate = parseEuro(raw)
    if (rate == null || rate > 999) redirect("/pay?error=rate")
    pay.hourlyRate = rate
  }
  if (!(await writeDriverPay(pay))) redirect("/pay?error=rate")
  revalidatePath("/pay")
  revalidatePath("/driver")
  redirect("/pay")
}

export async function saveWearRate(formData: FormData) {
  await requireOfficeSession()
  const raw = String(formData.get("wearRate") ?? "").trim()
  const pay = await readDriverPay()
  if (!raw) {
    pay.wearRate = null
  } else {
    const rate = parseEuro(raw)
    if (rate == null || rate <= 0 || rate > 99) redirect("/pay?error=wear")
    pay.wearRate = rate
  }
  if (!(await writeDriverPay(pay))) redirect("/pay?error=wear")
  revalidatePath("/pay")
  revalidatePath("/driver")
  redirect("/pay")
}

export async function saveFuelPrice(formData: FormData) {
  await requireOfficeSession()
  const raw = String(formData.get("fuelPrice") ?? "").trim()
  const pay = await readDriverPay()
  if (!raw) {
    pay.fuelPrice = null
  } else {
    const price = parseEuro(raw)
    if (price == null || price <= 0 || price > 99) redirect("/pay?error=fuel")
    pay.fuelPrice = price
  }
  if (!(await writeDriverPay(pay))) redirect("/pay?error=fuel")
  revalidatePath("/pay")
  revalidatePath("/driver")
  redirect("/pay")
}

export async function saveDriverPoints(formData: FormData) {
  await requireOfficeSession()
  const raw = String(formData.get("points") ?? "").trim()
  if (!/^\d{1,6}$/.test(raw)) redirect("/pay?error=points")
  const pay = await readDriverPay()
  pay.points = Number(raw)
  if (!(await writeDriverPay(pay))) redirect("/pay?error=points")
  revalidatePath("/pay")
  revalidatePath("/driver")
  redirect("/pay")
}

export async function addDriverBonus(formData: FormData) {
  await requireOfficeSession()
  const day = String(formData.get("day") ?? "").trim() || todayInBerlin()
  const kind = String(formData.get("kind") ?? "")
  const note = String(formData.get("note") ?? "").trim().slice(0, 80)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) redirect("/pay?error=bonus")
  if (kind !== "money" && kind !== "massage" && kind !== "car") redirect("/pay?error=bonus")
  const pay = await readDriverPay()
  if (kind === "money") {
    const amount = parseEuro(String(formData.get("amount") ?? ""))
    if (amount == null || amount <= 0 || amount > 9999) redirect("/pay?error=bonus")
    pay.bonuses.unshift({ id: crypto.randomUUID(), day, kind, amount, note })
  } else {
    if (!note) redirect("/pay?error=bonus")
    pay.bonuses.unshift({ id: crypto.randomUUID(), day, kind: kind as BonusKind, amount: null, note })
  }
  pay.bonuses = pay.bonuses.slice(0, 200)
  if (!(await writeDriverPay(pay))) redirect("/pay?error=bonus")
  revalidatePath("/pay")
  revalidatePath("/driver")
  redirect("/pay")
}

export async function deleteDriverBonus(formData: FormData) {
  await requireOfficeSession()
  const id = String(formData.get("id") ?? "")
  const pay = await readDriverPay()
  pay.bonuses = pay.bonuses.filter((bonus) => bonus.id !== id)
  if (!(await writeDriverPay(pay))) redirect("/pay?error=bonus")
  revalidatePath("/pay")
  revalidatePath("/driver")
  redirect("/pay")
}

function parseEuro(raw: string) {
  const cleaned = raw.trim().replace(/\s/g, "").replace(",", ".")
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null
  const value = Number(cleaned)
  if (!Number.isFinite(value) || value < 0) return null
  return Math.round(value * 100) / 100
}
