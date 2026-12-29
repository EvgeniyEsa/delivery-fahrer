export const OFFICE_MAIL_HOME = "/mail"
export const OFFICE_ADMIN_HOME = "/dashboard"
export const OFFICE_PATH_HEADER = "x-office-path"

export function officeMailReturn(pathname: string | null | undefined): "/mail" | null {
  if (!pathname) return null
  const path = pathname.split("?")[0]?.split("#")[0] ?? ""
  if (path === "/mail" || path === "/mail/" || path.startsWith("/mail/")) return OFFICE_MAIL_HOME
  return null
}

export function officeLoginNext(value: string | string[] | undefined): "/mail" | null {
  const raw = Array.isArray(value) ? value[0] : value
  if (raw === OFFICE_MAIL_HOME) return OFFICE_MAIL_HOME
  return officeMailReturn(raw)
}

export function officeAfterLogin(next: "/mail" | null): "/mail" | "/dashboard" {
  return next === OFFICE_MAIL_HOME ? OFFICE_MAIL_HOME : OFFICE_ADMIN_HOME
}

export function officeLoginHref(next: "/mail" | null, extra?: Record<string, string>): string {
  const parts: string[] = []
  if (next === OFFICE_MAIL_HOME) parts.push("next=/mail")
  if (extra) {
    for (const [key, value] of Object.entries(extra)) {
      parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    }
  }
  return parts.length > 0 ? `/office/login?${parts.join("&")}` : "/office/login"
}

export function officeFingerprintHref(next: "/mail" | null): string {
  return next === OFFICE_MAIL_HOME ? "/office/fingerprint?next=/mail" : "/office/fingerprint"
}

export function officePathFromReferer(referer: string | null | undefined): string | null {
  if (!referer) return null
  try {
    return new URL(referer).pathname
  } catch {
    return referer.startsWith("/") ? referer.split("?")[0] ?? null : null
  }
}

export function officeMailManifestActive(next: "/mail" | null) {
  return next === OFFICE_MAIL_HOME
}
