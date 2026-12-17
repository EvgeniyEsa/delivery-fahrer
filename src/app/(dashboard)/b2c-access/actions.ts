"use server"

import { revalidatePath } from "next/cache"

import { clearB2bPassword, saveB2bPassword } from "@/lib/b2b-passwords"
import { isClientBakery, writeCabinetBakery } from "@/lib/cabinet-bakery"
import { requireOfficeSession } from "@/lib/office-session"
import { listSubscribers, markSubscriberOpened } from "@/lib/subscribers"
import type { PasswordState } from "@/app/(dashboard)/b2b-access/actions"

export async function saveCabinetBakery(subscriberId: string, bakery: string) {
  await requireOfficeSession()
  if (!isClientBakery(bakery)) return { ok: false as const, error: "Выберите пекарню." }
  const subscribers = await listSubscribers()
  const subscriber = subscribers.find((item) => item.id === subscriberId && item.segment === "b2c" && !item.archivedAt)
  if (!subscriber) return { ok: false as const, error: "Клиент не найден." }
  const name = subscriber.name.trim().toLocaleLowerCase("ru")
  const address = subscriber.address.trim().toLocaleLowerCase("ru")
  const ids = subscribers
    .filter(
      (item) =>
        !item.archivedAt &&
        item.segment === "b2c" &&
        item.name.trim().toLocaleLowerCase("ru") === name &&
        item.address.trim().toLocaleLowerCase("ru") === address,
    )
    .map((item) => item.id)
  const saved = await writeCabinetBakery(ids.length > 0 ? ids : [subscriberId], bakery)
  if (!saved) return { ok: false as const, error: "Не удалось сохранить." }
  revalidatePath("/b2c-access")
  revalidatePath("/abo", "layout")
  return { ok: true as const }
}

export async function saveB2cAccess(
  _previous: PasswordState,
  formData: FormData,
): Promise<PasswordState> {
  await requireOfficeSession()
  const subscriberId = String(formData.get("subscriberId") ?? "").trim()
  const subscribers = await listSubscribers()
  const subscriber = subscribers.find((item) => item.id === subscriberId && item.segment === "b2c" && !item.archivedAt)
  if (!subscriber) return { ok: false, error: "Клиент не найден." }

  const result = await saveB2bPassword({
    subscriberId,
    login: String(formData.get("login") ?? ""),
    password: String(formData.get("password") ?? ""),
  })
  if (!result.ok) return result
  try {
    await markSubscriberOpened(subscriberId)
  } catch {
    // Пароль уже записан. Дата пароля всё равно поднимает карточку.
  }

  revalidatePath("/b2c-access")
  return {
    ok: true,
    message: String(formData.get("password") ?? "").trim()
      ? `Пароль для ${subscriber.name} сохранён. Передайте его клиенту.`
      : `Почта для ${subscriber.name} обновлена.`,
  }
}

export async function removeB2cAccess(
  _previous: PasswordState,
  formData: FormData,
): Promise<PasswordState> {
  await requireOfficeSession()
  const subscriberId = String(formData.get("subscriberId") ?? "").trim()
  const result = await clearB2bPassword(subscriberId)
  if (!result.ok) return result
  revalidatePath("/b2c-access")
  return { ok: true, message: "Пароль убран. Ссылка снова открывается без входа." }
}
