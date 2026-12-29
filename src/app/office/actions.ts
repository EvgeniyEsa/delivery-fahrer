"use server"

import { headers } from "next/headers"
import { redirect } from "next/navigation"
import QRCode from "qrcode"

import type { AuthenticationResponseJSON, RegistrationResponseJSON } from "@simplewebauthn/server"

import {
  OFFICE_LOGIN_WARN,
  officeClientKey,
  officeLoginLocked,
  officeLoginWarn,
  recordOfficeLoginFailure,
  recordOfficeLoginSuccess,
} from "@/lib/office-login-guard"
import { loadOfficeLoginGuard, saveOfficeLoginGuard } from "@/lib/office-login-guard-file"
import {
  normalizeOfficeLogin,
  officeHasPassword,
  officePasswordHash,
  officePasswordMatches,
  officeIsProtected,
  readOfficeAuth,
  writeOfficeAuth,
} from "@/lib/office-store"
import { officeLoginHref } from "@/lib/office-mail-return"
import { officeReturnFromRequest } from "@/lib/office-mail-return-request"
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
import {
  OFFICE_PASSWORD_EXPIRED,
  OFFICE_PASSWORD_FINGERPRINT,
  OFFICE_PASSWORD_RULE,
  OFFICE_PASSWORD_WEAK,
  officePasswordExpired,
  officePasswordProblem,
} from "@/lib/office-password"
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
  if (officeHasPassword(record)) return "Войдите почтой, паролем и кодом."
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
  const code = String(formData.get("code") ?? "")
  if (!login) return "Укажите почту целиком, с @ и доменом."
  if (officePasswordProblem(password) && !officeHasPassword(record)) return OFFICE_PASSWORD_RULE

  const client = officeHasPassword(record) ? await officeLoginClient() : ""
  if (client) {
    const book = await loadOfficeLoginGuard()
    if (officeLoginLocked(book, client, Date.now())) return OFFICE_LOGIN_WARN
  }

  if (!officeHasPassword(record)) {
    if (!totpMatches(record.totpSecret, code)) {
      return "Код из Google Authenticator не совпал. Он нужен, чтобы задать пароль."
    }
    try {
      await writeOfficeAuth({
        ...record,
        totpConfirmed: true,
        login,
        ...officePasswordHash(password),
        passwordSetAt: new Date().toISOString(),
      })
    } catch {
      return "Не удалось сохранить пароль."
    }
  } else if (login !== record.login || !officePasswordMatches(record, password)) {
    return noteOfficeLoginFailure(client, "Почта или пароль не подошли.")
  } else if (officePasswordProblem(password)) {
    return OFFICE_PASSWORD_WEAK
  } else if (officePasswordExpired(record.passwordSetAt)) {
    return OFFICE_PASSWORD_EXPIRED
  } else if (!totpMatches(record.totpSecret, code)) {
    return noteOfficeLoginFailure(client, "Код не совпал. Введите текущие 6 цифр из Google Authenticator.")
  } else if (!record.passwordSetAt) {
    try {
      await writeOfficeAuth({ ...record, passwordSetAt: new Date().toISOString() })
    } catch {
      return "Не удалось записать срок пароля."
    }
  }

  if (client) await saveOfficeLoginGuard(recordOfficeLoginSuccess(await loadOfficeLoginGuard(), client))
  if (!(await openOfficeSession())) return "Сессия сервера не настроена."
  const saved = officeHasPassword(record) ? record : await readOfficeAuth()
  return saved && saved.passkeys.length > 0 ? "signed-in" : "add-fingerprint"
}

async function officeLoginClient() {
  const headerStore = await headers()
  return officeClientKey(headerStore.get("x-forwarded-for"), headerStore.get("x-real-ip"))
}

async function noteOfficeLoginFailure(client: string, message: string) {
  const now = Date.now()
  const book = recordOfficeLoginFailure(await loadOfficeLoginGuard(), client, now)
  await saveOfficeLoginGuard(book)
  return officeLoginWarn(book, client, now) ? OFFICE_LOGIN_WARN : message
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
  const record = await readOfficeAuth()
  if (!record?.passwordSetAt) return { ok: false as const, error: OFFICE_PASSWORD_FINGERPRINT }
  if (officePasswordExpired(record.passwordSetAt)) return { ok: false as const, error: OFFICE_PASSWORD_EXPIRED }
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
  redirect(officeLoginHref(await officeReturnFromRequest()))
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
    passwordSetAt: "",
    passkeys: [],
  }
  await writeOfficeAuth(created)
  return created
}
