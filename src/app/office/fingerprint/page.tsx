import type { Metadata } from "next"
import { connection } from "next/server"
import { redirect } from "next/navigation"
import { Suspense } from "react"

import { OfficeFingerprintForm } from "@/components/office-fingerprint-form"
import {
  officeAfterLogin,
  officeLoginHref,
  officeLoginNext,
  officeMailManifestActive,
} from "@/lib/office-mail-return"
import { hasOfficeSession } from "@/lib/office-session"
import { officeHasPassword, readOfficeAuth } from "@/lib/office-store"

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>
}): Promise<Metadata> {
  const params = await searchParams
  if (!officeMailManifestActive(officeLoginNext(params.next))) return {}
  return {
    title: "Почта",
    applicationName: "Почта",
    description: "Ящики broetli.com",
    manifest: "/mail.webmanifest",
    appleWebApp: {
      capable: true,
      title: "Почта",
      statusBarStyle: "default",
    },
  }
}

export default function OfficeFingerprintPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>
}) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-4 py-10">
      <Suspense fallback={<p className="text-muted-foreground">Готовим отпечаток…</p>}>
        <Fingerprint searchParams={searchParams} />
      </Suspense>
    </main>
  )
}

async function Fingerprint({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>
}) {
  await connection()
  const params = await searchParams
  const next = officeLoginNext(params.next)
  const afterLogin = officeAfterLogin(next)
  if (!(await hasOfficeSession())) redirect(officeLoginHref(next))
  const record = await readOfficeAuth()
  if (!record || !officeHasPassword(record)) redirect(officeLoginHref(next))
  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">Отпечаток</h1>
        <p className="text-sm text-muted-foreground">
          {next
            ? "Приложите палец на этом телефоне. В следующий раз кнопка «Войти по отпечатку» откроет ящики без пароля."
            : "Приложите палец на этом телефоне. В следующий раз кнопка «Войти по отпечатку» откроет админку без пароля."}
        </p>
      </div>
      <OfficeFingerprintForm afterLogin={afterLogin} />
    </>
  )
}
