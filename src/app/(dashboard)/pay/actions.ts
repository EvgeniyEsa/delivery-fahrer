"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import { todayInBerlin } from "@/lib/delivery-date"
import { readDriverPay, writeDriverPay } from "@/lib/driver-pay"
import type { BonusKind } from "@/lib/driver-pay-math"
import { currentOfficeDriver, driverPayPath, listOfficeDrivers } from "@/lib/office-drivers"
import { requireOfficeSession } from "@/lib/office-session"

async function payHome(error?: string) {
  const driver = currentOfficeDriver(await listOfficeDrivers())
  const path = driverPayPath(driver.id)
  revalidatePath(path)
  revalidatePath("/drivers/pay")
  revalidatePath("/pay")
  return error ? `${path}?error=${error}` : path
}

export async function saveDriverRate(formData: FormData) {
  await requireOfficeSession()
  const raw = String(formData.get("hourlyRate") ?? "").trim()
  const pay = await readDriverPay()
  if (!raw) {
    pay.hourlyRate = null
  } else {
    const rate = parseEuro(raw)
    if (rate == null || rate > 999) redirect(await payHome("rate"))
    pay.hourlyRate = rate
  }
  if (!(await writeDriverPay(pay))) redirect(await payHome("rate"))
  revalidatePath("/pay")
  revalidatePath("/driver")
  redirect(await payHome())
}

export async function saveWearRate(formData: FormData) {
  await requireOfficeSession()
  const raw = String(formData.get("wearRate") ?? "").trim()
  const pay = await readDriverPay()
  if (!raw) {
    pay.wearRate = null
  } else {
    const rate = parseEuro(raw)
    if (rate == null || rate <= 0 || rate > 99) redirect(await payHome("wear"))
    pay.wearRate = rate
  }
  if (!(await writeDriverPay(pay))) redirect(await payHome("wear"))
  revalidatePath("/pay")
  revalidatePath("/driver")
  redirect(await payHome())
}

export async function saveFuelPrice(formData: FormData) {
  await requireOfficeSession()
  const raw = String(formData.get("fuelPrice") ?? "").trim()
  const pay = await readDriverPay()
  if (!raw) {
    pay.fuelPrice = null
  } else {
    const price = parseEuro(raw)
    if (price == null || price <= 0 || price > 99) redirect(await payHome("fuel"))
    pay.fuelPrice = price
  }
  if (!(await writeDriverPay(pay))) redirect(await payHome("fuel"))
  revalidatePath("/pay")
  revalidatePath("/driver")
  redirect(await payHome())
}

export async function saveDriverPoints(formData: FormData) {
  await requireOfficeSession()
  const raw = String(formData.get("points") ?? "").trim()
  if (!/^\d{1,6}$/.test(raw)) redirect(await payHome("points"))
  const pay = await readDriverPay()
  pay.points = Number(raw)
  if (!(await writeDriverPay(pay))) redirect(await payHome("points"))
  revalidatePath("/pay")
  revalidatePath("/driver")
  redirect(await payHome())
}

export async function addDriverBonus(formData: FormData) {
  await requireOfficeSession()
  const day = String(formData.get("day") ?? "").trim() || todayInBerlin()
  const kind = String(formData.get("kind") ?? "")
  const note = String(formData.get("note") ?? "").trim().slice(0, 80)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) redirect(await payHome("bonus"))
  if (kind !== "money" && kind !== "massage" && kind !== "car") redirect(await payHome("bonus"))
  const pay = await readDriverPay()
  if (kind === "money") {
    const amount = parseEuro(String(formData.get("amount") ?? ""))
    if (amount == null || amount <= 0 || amount > 9999) redirect(await payHome("bonus"))
    pay.bonuses.unshift({ id: crypto.randomUUID(), day, kind, amount, note })
  } else {
    if (!note) redirect(await payHome("bonus"))
    pay.bonuses.unshift({ id: crypto.randomUUID(), day, kind: kind as BonusKind, amount: null, note })
  }
  pay.bonuses = pay.bonuses.slice(0, 200)
  if (!(await writeDriverPay(pay))) redirect(await payHome("bonus"))
  revalidatePath("/pay")
  revalidatePath("/driver")
  redirect(await payHome())
}

export async function deleteDriverBonus(formData: FormData) {
  await requireOfficeSession()
  const id = String(formData.get("id") ?? "")
  const pay = await readDriverPay()
  pay.bonuses = pay.bonuses.filter((bonus) => bonus.id !== id)
  if (!(await writeDriverPay(pay))) redirect(await payHome("bonus"))
  revalidatePath("/pay")
  revalidatePath("/driver")
  redirect(await payHome())
}

function parseEuro(raw: string) {
  const cleaned = raw.trim().replace(/\s/g, "").replace(",", ".")
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null
  const value = Number(cleaned)
  if (!Number.isFinite(value) || value < 0) return null
  return Math.round(value * 100) / 100
}
