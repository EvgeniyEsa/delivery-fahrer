"use server"

import { revalidatePath } from "next/cache"

import { chosenPortalBakery, ensureB2bPortal } from "@/lib/b2b-portal-create"
import { clearB2bPassword, saveB2bPassword } from "@/lib/b2b-passwords"
import { writeCabinetGuide } from "@/lib/cabinet-guide"
import { listB2bPortals } from "@/lib/b2b-portals"
import { listSubscribers } from "@/lib/subscribers"
import { requireOfficeSession } from "@/lib/office-session"

export type PasswordState = { ok: true; message: string } | { ok: false; error: string } | null

export async function saveB2bAccess(
  _previous: PasswordState,
  formData: FormData,
): Promise<PasswordState> {
  await requireOfficeSession()
  const subscriberId = String(formData.get("subscriberId") ?? "").trim()
  const subscribers = await listSubscribers()
  const subscriber = subscribers.find((item) => item.id === subscriberId && item.segment === "b2b" && !item.archivedAt)
  if (!subscriber) return { ok: false, error: "Клиент не найден." }

  const result = await saveB2bPassword({
    subscriberId,
    login: String(formData.get("login") ?? ""),
    password: String(formData.get("password") ?? ""),
  })
  if (!result.ok) return result
  const guideSaved = await writeCabinetGuide([subscriberId], String(formData.get("guide") ?? ""))
  if (!guideSaved) return { ok: false, error: "Не удалось сохранить текст «Как пользоваться»." }

  const portals = await listB2bPortals()
  const existing = portals.find((portal) => portal.subscriberId === subscriberId)
  let created = false
  if (!existing) {
    const bakery = chosenPortalBakery(String(formData.get("bakery") ?? "").trim(), subscriber)
    if (!bakery) return { ok: false, error: "Выберите пекарню." }
    const portal = await ensureB2bPortal(subscriberId, bakery)
    if (!portal.ok) return portal
    created = portal.created
  }

  revalidatePath("/b2b-access")
  revalidatePath("/subscriptions")
  revalidatePath("/order", "layout")
  const passwordSaved = Boolean(String(formData.get("password") ?? "").trim())
  if (created) {
    return {
      ok: true,
      message: passwordSaved
        ? `Пароль для ${subscriber.name} сохранён. Страница заказа создана. Передайте ссылку клиенту.`
        : `Страница заказа для ${subscriber.name} создана.`,
    }
  }
  return {
    ok: true,
    message: passwordSaved
      ? `Пароль для ${subscriber.name} сохранён. Передайте его клиенту.`
      : `Вход для ${subscriber.name} обновлён.`,
  }
}

export async function removeB2bAccess(
  _previous: PasswordState,
  formData: FormData,
): Promise<PasswordState> {
  await requireOfficeSession()
  const subscriberId = String(formData.get("subscriberId") ?? "").trim()
  const result = await clearB2bPassword(subscriberId)
  if (!result.ok) return result
  revalidatePath("/b2b-access")
  return { ok: true, message: "Пароль убран. Ссылка снова открывается без входа." }
}
