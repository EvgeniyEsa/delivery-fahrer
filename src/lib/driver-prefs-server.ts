import { cookies } from "next/headers"

import { driverLocale, normalizeDriverLang, normalizeDriverTheme } from "@/lib/driver-phrases"

export async function readDriverPrefs() {
  const store = await cookies()
  const lang = normalizeDriverLang(store.get("driver-lang")?.value)
  const theme = normalizeDriverTheme(store.get("driver-theme")?.value)
  return { lang, theme, locale: driverLocale(lang) }
}
