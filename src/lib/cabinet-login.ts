const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const NAME = /^[\p{L}\p{N}][\p{L}\p{N} .'-]{0,78}[\p{L}\p{N}.]$/u

export function normalizeCabinetLogin(value: string) {
  const login = value.trim().replace(/\s+/g, " ").toLowerCase()
  if (!login) return ""
  if (login.includes("@")) return EMAIL.test(login) ? login : ""
  return NAME.test(login) ? login : ""
}
