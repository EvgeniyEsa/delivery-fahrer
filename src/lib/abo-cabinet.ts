import { createHmac, timingSafeEqual } from "node:crypto"

export function aboTokenFor(subscriberId: string) {
  const secret = sessionSecret()
  if (!secret || !subscriberId) return ""
  return `${subscriberId}.${sign(secret, subscriberId)}`
}

export function aboSubscriberId(token: string) {
  const secret = sessionSecret()
  const value = token.trim()
  const dot = value.lastIndexOf(".")
  if (!secret || dot <= 0) return ""
  const subscriberId = value.slice(0, dot)
  const signature = value.slice(dot + 1)
  const expected = sign(secret, subscriberId)
  const left = Buffer.from(signature)
  const right = Buffer.from(expected)
  if (left.length !== right.length || !timingSafeEqual(left, right)) return ""
  return subscriberId
}

function sign(secret: string, subscriberId: string) {
  return createHmac("sha256", secret).update(`b2c:${subscriberId}`).digest("base64url")
}

function sessionSecret() {
  const secret = process.env.SESSION_SECRET
  if (!secret || secret.length < 32) return ""
  return secret
}
