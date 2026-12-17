import { connection } from "next/server"
import Link from "next/link"
import { Suspense } from "react"

import { chooseOfficePassword } from "@/app/office/forgot/actions"
import { ResetChooseForm } from "@/components/password-reset-forms"
import { resetTokenIsLive } from "@/lib/password-reset"

export default function OfficeResetPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>
}) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-4 py-10">
      <Suspense fallback={<p className="text-muted-foreground">Link wird geprüft…</p>}>
        <ResetBody searchParams={searchParams} />
      </Suspense>
    </main>
  )
}

async function ResetBody({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>
}) {
  await connection()
  const params = await searchParams
  const token = Array.isArray(params.token) ? params.token[0] ?? "" : params.token ?? ""
  const live = await resetTokenIsLive(token)

  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">Neues Passwort</h1>
        <p className="text-sm text-muted-foreground">
          Mindestens 12 Zeichen und mindestens ein Zeichen, das kein Buchstabe und keine Ziffer ist. Das Passwort wird
          einmal im Jahr geändert. Der Link gilt nur einmal.
        </p>
      </div>
      {live ? (
        <ResetChooseForm
          action={chooseOfficePassword}
          token={token}
          passwordLabel="Neues Passwort"
          againLabel="Noch einmal"
          button="Passwort speichern"
          pendingLabel="Wird gespeichert…"
          minLength={12}
          showLabel="Passwort anzeigen"
          hideLabel="Passwort verbergen"
        />
      ) : (
        <div className="flex flex-col gap-4">
          <p className="text-sm">Der Link gilt nicht mehr. Bitten Sie um einen neuen.</p>
          <Link href="/office/forgot" className="text-sm text-muted-foreground underline">
            Passwort vergessen
          </Link>
        </div>
      )}
    </>
  )
}
