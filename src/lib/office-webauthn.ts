import { headers } from "next/headers"
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from "@simplewebauthn/server"

import {
  clearOfficeChallenge,
  readOfficeChallenge,
  saveOfficeChallenge,
} from "@/lib/office-session"
import {
  readOfficeAuth,
  writeOfficeAuth,
  type OfficeAuthRecord,
  type OfficePasskey,
} from "@/lib/office-store"

export async function officeFingerprintOptions(record: OfficeAuthRecord) {
  const relyingParty = await officeRelyingParty()
  const options = await generateAuthenticationOptions({
    rpID: relyingParty.id,
    userVerification: "required",
    allowCredentials: record.passkeys.map((passkey) => ({
      id: passkey.id,
      transports: passkey.transports,
    })),
  })
  const saved = await saveOfficeChallenge("login", options.challenge)
  if (!saved) return { ok: false as const, error: "Сессия сервера не настроена." }
  return { ok: true as const, options }
}

export async function officeFingerprintLogin(response: AuthenticationResponseJSON) {
  const record = await readOfficeAuth()
  if (!record) return { ok: false as const, error: "Вход по отпечатку ещё не добавлен." }
  const passkey = record.passkeys.find((item) => item.id === response.id)
  const challenge = await readOfficeChallenge("login")
  if (!passkey || !challenge) {
    return { ok: false as const, error: "Отпечаток устарел. Нажмите кнопку ещё раз." }
  }

  const relyingParty = await officeRelyingParty()
  let verified = false
  let counter = passkey.counter
  try {
    const result = await verifyAuthenticationResponse({
      response,
      expectedChallenge: challenge,
      expectedOrigin: relyingParty.origin,
      expectedRPID: relyingParty.id,
      requireUserVerification: true,
      credential: {
        id: passkey.id,
        publicKey: Buffer.from(passkey.publicKey, "base64url"),
        counter: passkey.counter,
        transports: passkey.transports,
      },
    })
    verified = result.verified
    counter = result.authenticationInfo.newCounter
  } catch {
    verified = false
  }
  await clearOfficeChallenge()
  if (!verified) return { ok: false as const, error: "Отпечаток не подошёл." }

  await writeOfficeAuth({
    ...record,
    passkeys: record.passkeys.map((item) => (item.id === passkey.id ? { ...item, counter } : item)),
  })
  return { ok: true as const }
}

export async function officeFingerprintRegistration(record: OfficeAuthRecord) {
  const relyingParty = await officeRelyingParty()
  const options = await generateRegistrationOptions({
    rpName: "Brötli",
    rpID: relyingParty.id,
    userName: record.login,
    userDisplayName: "Админка",
    userID: new TextEncoder().encode("broetli-office"),
    attestationType: "none",
    authenticatorSelection: {
      authenticatorAttachment: "platform",
      residentKey: "preferred",
      userVerification: "required",
    },
    preferredAuthenticatorType: "localDevice",
    excludeCredentials: record.passkeys.map((passkey) => ({
      id: passkey.id,
      transports: passkey.transports,
    })),
  })
  const saved = await saveOfficeChallenge("register", options.challenge)
  if (!saved) return { ok: false as const, error: "Сессия сервера не настроена." }
  return { ok: true as const, options }
}

export async function officeFingerprintSave(response: RegistrationResponseJSON) {
  const record = await readOfficeAuth()
  const challenge = await readOfficeChallenge("register")
  if (!record || !challenge) {
    return { ok: false as const, error: "Добавление отпечатка устарело. Нажмите кнопку ещё раз." }
  }
  const relyingParty = await officeRelyingParty()
  try {
    const result = await verifyRegistrationResponse({
      response,
      expectedChallenge: challenge,
      expectedOrigin: relyingParty.origin,
      expectedRPID: relyingParty.id,
      requireUserVerification: true,
    })
    await clearOfficeChallenge()
    if (!result.verified) return { ok: false as const, error: "Телефон не подтвердил отпечаток." }
    const credential = result.registrationInfo.credential
    const passkey: OfficePasskey = {
      id: credential.id,
      publicKey: Buffer.from(credential.publicKey).toString("base64url"),
      counter: credential.counter,
      transports: credential.transports,
    }
    const passkeys = record.passkeys.filter((item) => item.id !== passkey.id)
    await writeOfficeAuth({ ...record, passkeys: [...passkeys, passkey] })
    return { ok: true as const }
  } catch {
    await clearOfficeChallenge()
    return { ok: false as const, error: "Телефон не подтвердил отпечаток." }
  }
}

async function officeRelyingParty() {
  const headerStore = await headers()
  const host = (headerStore.get("x-forwarded-host") ?? headerStore.get("host") ?? "order.broetli.com")
    .split(",")[0]
    ?.trim()
  const hostname = host?.split(":")[0] || "order.broetli.com"
  const proto = headerStore.get("x-forwarded-proto")?.split(",")[0]?.trim()
    || (hostname === "localhost" ? "http" : "https")
  return { id: hostname, origin: `${proto}://${host}` }
}
