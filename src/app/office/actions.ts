"use server"

import { redirect } from "next/navigation"
import QRCode from "qrcode"

import type { AuthenticationResponseJSON, RegistrationResponseJSON } from "@simplewebauthn/server"

import {
  normalizeOfficeLogin,
  officeHasPassword,
  officePasswordHash,
  officePasswordMatches,
  officeIsProtected,
  readOfficeAuth,
  writeOfficeAuth,
} from "@/lib/office-store"
import {
  closeOfficeSession,
  hasOfficeSession,
  openOfficeSession,
} from "@/lib/office-session"
import {
  officeFingerprintLogin,
  officeFingerprintOptions,
  officeFingerprintRegistration,
  officeFingerprintSave,
} from "@/lib/office-webauthn"
import { createTotpSecret, totpAuthUrl, totpMatches } from "@/lib/totp"

export async function officeSetupView() {
  const record = await ensureSetupRecord()
  if (await hasOfficeSession() && officeIsProtected(record)) redirect("/dashboard")
  if (officeIsProtected(record)) redirect("/office/login")
  return {
    qr: await QRCode.toDataURL(totpAuthUrl(record.totpSecret), { margin: 1, width: 240 }),
  }
}

export async function confirmOfficeTotp(
  _previous: string | null,
  formData: FormData,
): Promise<string | null> {
  const record = await readOfficeAuth()
  if (!record || record.totpConfirmed) redirect("/office/login")
  if (!totpMatches(record.totpSecret, String(formData.get("code") ?? ""))) {
    return "Код не совпал. Введите текущие 6 цифр из Google Authenticator."
  }
  await writeOfficeAuth({ ...record, totpConfirmed: true })
  if (!(await openOfficeSession())) return "Сессия сервера не настроена."
  return "signed-in"
}

export async function loginOfficeWithCode(
  _previous: string | null,
  formData: FormData,
): Promise<string | null> {
  const record = await readOfficeAuth()
  if (!record) redirect("/office/setup")
  if (!totpMatches(record.totpSecret, String(formData.get("code") ?? ""))) {
    return "Код не совпал. Нажмите плюс в Google Authenticator, отсканируйте код на экране и введите 6 цифр из новой записи."
  }
  if (!record.totpConfirmed) await writeOfficeAuth({ ...record, totpConfirmed: true })
  if (!(await openOfficeSession())) return "Сессия сервера не настроена."
  return "signed-in"
}

export async function loginOfficeWithPassword(
  _previous: string | null,
  formData: FormData,
): Promise<string | null> {
  const record = await readOfficeAuth()
  if (!record) redirect("/office/setup")
  const login = normalizeOfficeLogin(String(formData.get("login") ?? ""))
  const password = String(formData.get("password") ?? "")
  if (!login) return "Укажите почту целиком, с @ и доменом."
  if (password.length < 8) return "Пароль должен быть не короче 8 знаков."

  if (!officeHasPassword(record)) {
    if (!totpMatches(record.totpSecret, String(formData.get("code") ?? ""))) {
      return "Код из Google Authenticator не совпал. Он нужен один раз, чтобы задать пароль."
    }
    try {
      await writeOfficeAuth({
        ...record,
        totpConfirmed: true,
        login,
        ...officePasswordHash(password),
      })
    } catch {
      return "Не удалось сохранить пароль."
    }
  } else if (login !== record.login || !officePasswordMatches(record, password)) {
    return "Почта или пароль не подошли."
  }

  if (!(await openOfficeSession())) return "Сессия сервера не настроена."
  const saved = officeHasPassword(record) ? record : await readOfficeAuth()
  return saved && saved.passkeys.length > 0 ? "signed-in" : "add-fingerprint"
}

export async function beginOfficeFingerprintLogin() {
  const record = await readOfficeAuth()
  if (!record || record.passkeys.length === 0) {
    return { ok: false as const, error: "Отпечаток ещё не добавлен. Сначала войдите паролем." }
  }
  return officeFingerprintOptions(record)
}

export async function finishOfficeFingerprintLogin(response: AuthenticationResponseJSON) {
  const result = await officeFingerprintLogin(response)
  if (!result.ok) return result
  if (!(await openOfficeSession())) return { ok: false as const, error: "Сессия сервера не настроена." }
  return { ok: true as const }
}

export async function beginOfficeFingerprintRegister() {
  if (!(await hasOfficeSession())) return { ok: false as const, error: "Сначала войдите паролем." }
  const record = await readOfficeAuth()
  if (!record || !officeHasPassword(record)) {
    return { ok: false as const, error: "Сначала задайте почту и пароль." }
  }
  return officeFingerprintRegistration(record)
}

export async function finishOfficeFingerprintRegister(response: RegistrationResponseJSON) {
  if (!(await hasOfficeSession())) return { ok: false as const, error: "Сначала войдите паролем." }
  return officeFingerprintSave(response)
}

export async function logoutOffice() {
  await closeOfficeSession()
  redirect("/office/login")
}

async function ensureSetupRecord() {
  const existing = await readOfficeAuth()
  if (existing) return existing
  const created = {
    totpSecret: createTotpSecret(),
    totpConfirmed: false,
    login: "",
    passwordSalt: "",
    passwordHash: "",
    passkeys: [],
  }
  await writeOfficeAuth(created)
  return created
}
