"use server"

import { redirect } from "next/navigation"

import { applyPasswordReset, requestPasswordReset } from "@/lib/password-reset"

const EMAIL = "Bitte die E-Mail vollständig angeben."
const UNKNOWN = "Diese E-Mail ist nicht hinterlegt. Es wurde nichts gesendet."
const MAILBOX = "Der E-Mail-Versand ist noch nicht verbunden."
const SEND = "Die E-Mail ist nicht hinausgegangen. Bitte gleich noch einmal versuchen."
const SAVE = "Das neue Passwort konnte nicht gespeichert werden."
const SHORT = "Das Passwort braucht mindestens 8 Zeichen."
const MISMATCH = "Die Passwörter stimmen nicht überein."
const LINK = "Der Link gilt nicht mehr. Bitten Sie um einen neuen."

export async function requestB2bReset(_state: { sent: true } | { error: string } | null, formData: FormData) {
  let result: Awaited<ReturnType<typeof requestPasswordReset>>
  try {
    result = await requestPasswordReset("b2b", String(formData.get("login") ?? ""))
  } catch {
    return { error: SEND }
  }
  if (!result.ok) {
    if (result.error === "email") return { error: EMAIL }
    if (result.error === "unknown") return { error: UNKNOWN }
    if (result.error === "mailbox") return { error: MAILBOX }
    if (result.error === "send") return { error: SEND }
    return { error: SAVE }
  }
  return { sent: true as const }
}

export async function chooseB2bPassword(_state: { error: string } | null, formData: FormData) {
  const result = await applyPasswordReset(
    String(formData.get("token") ?? ""),
    String(formData.get("password") ?? ""),
    String(formData.get("again") ?? ""),
  )
  if (!result.ok) {
    if (result.error === "short") return { error: SHORT }
    if (result.error === "mismatch") return { error: MISMATCH }
    if (result.error === "link") return { error: LINK }
    return { error: SAVE }
  }
  redirect("/order/login?reset=1")
}
