import { connection } from "next/server"
import { redirect } from "next/navigation"
import { Suspense } from "react"

import { OfficeFingerprintForm } from "@/components/office-fingerprint-form"
import { hasOfficeSession } from "@/lib/office-session"
import { officeHasPassword, readOfficeAuth } from "@/lib/office-store"

export default function OfficeFingerprintPage() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-4 py-10">
      <Suspense fallback={<p className="text-muted-foreground">Готовим отпечаток…</p>}>
        <Fingerprint />
      </Suspense>
    </main>
  )
}

async function Fingerprint() {
  await connection()
  if (!(await hasOfficeSession())) redirect("/office/login")
  const record = await readOfficeAuth()
  if (!record || !officeHasPassword(record)) redirect("/office/login")
  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">Отпечаток</h1>
        <p className="text-sm text-muted-foreground">
          Приложите палец на этом телефоне. В следующий раз кнопка «Войти по отпечатку» откроет админку без пароля.
        </p>
      </div>
      <OfficeFingerprintForm />
    </>
  )
}
