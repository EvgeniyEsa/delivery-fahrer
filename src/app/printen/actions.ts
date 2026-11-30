"use server"

import { redirect } from "next/navigation"

import { verifyPrintenLogin } from "@/lib/printen-access"
import { closePrintenSession, openPrintenSession } from "@/lib/printen-session"

export type PrintenLoginState = { ok: false; error: string } | null

export async function loginPrinten(_previous: PrintenLoginState, formData: FormData): Promise<PrintenLoginState> {
  const record = await verifyPrintenLogin(String(formData.get("name") ?? ""), String(formData.get("password") ?? ""))
  if (!record) return { ok: false, error: "Имя или пароль не подходят." }
  if (!(await openPrintenSession())) return { ok: false, error: "Не удалось открыть вход." }
  redirect("/printen")
}

export async function logoutPrinten() {
  await closePrintenSession()
  redirect("/printen")
}
