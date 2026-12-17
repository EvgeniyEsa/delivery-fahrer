"use server"

import { cookies } from "next/headers"
import { redirect } from "next/navigation"

import { checkDriverCredentials, openDriverSession } from "@/lib/driver-auth"
import { driverPhrase, normalizeDriverLang } from "@/lib/driver-phrases"

export async function loginDriver(_state: string | null, formData: FormData) {
  const login = String(formData.get("login") ?? "")
  const password = String(formData.get("password") ?? "")
  const lang = normalizeDriverLang((await cookies()).get("driver-lang")?.value)
  const result = checkDriverCredentials(login, password)
  if (result === "missing") return driverPhrase(lang, "loginMissing")
  if (result !== "ok" || !(await openDriverSession())) return driverPhrase(lang, "loginWrong")
  redirect("/driver")
}
