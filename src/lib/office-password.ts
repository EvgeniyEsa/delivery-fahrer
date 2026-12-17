const YEAR_MS = 365 * 24 * 60 * 60 * 1000

export const OFFICE_PASSWORD_RULE =
  "Пароль: не короче 12 знаков и хотя бы один знак, который не буква и не цифра."

export const OFFICE_PASSWORD_WEAK =
  "Этот пароль больше не подходит: нужно 12 знаков и хотя бы один спецсимвол. Задайте новый через «Забыл пароль»."

export const OFFICE_PASSWORD_EXPIRED = "Паролю больше года. Задайте новый через «Забыл пароль»."

export const OFFICE_PASSWORD_SAME = "Новый пароль должен отличаться от прежнего."

export const OFFICE_PASSWORD_FINGERPRINT =
  "Сначала войдите почтой и паролем и подтвердите код. Потом отпечаток снова заработает."

export function officePasswordProblem(password: string) {
  if (password.length < 12) return "length" as const
  if (!/[^\p{L}\p{N}]/u.test(password)) return "special" as const
  return null
}

export function officePasswordExpired(setAt: string, now = Date.now()) {
  const set = Date.parse(setAt)
  if (!Number.isFinite(set)) return false
  return now - set > YEAR_MS
}
