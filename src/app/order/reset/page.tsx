import { connection } from "next/server"
import Link from "next/link"
import { Suspense } from "react"

import { chooseB2bPassword } from "@/app/order/forgot/actions"
import { ResetChooseForm } from "@/components/password-reset-forms"
import { resetTokenIsLive } from "@/lib/password-reset"

export default function OrderResetPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>
}) {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-col gap-6 px-4 py-8">
      <Suspense fallback={<p className="text-sm text-muted-foreground">Link wird geprüft…</p>}>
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
      <header className="flex flex-col gap-1">
        <img src="/brand/brotli.png" alt="Brötli" className="h-12 w-auto self-start" />
        <h1 className="mt-4 text-3xl font-semibold tracking-tight">Neues Passwort</h1>
        <p className="text-sm text-muted-foreground">Mindestens 8 Zeichen. Der Link gilt nur einmal.</p>
      </header>
      {live ? (
        <ResetChooseForm
          action={chooseB2bPassword}
          token={token}
          passwordLabel="Neues Passwort"
          againLabel="Wiederholen"
          button="Passwort speichern"
          pendingLabel="…"
        />
      ) : (
        <div className="flex flex-col gap-4">
          <p className="text-sm">Der Link gilt nicht mehr. Bitten Sie um einen neuen.</p>
          <Link href="/order/forgot" className="text-sm text-muted-foreground underline">
            Passwort vergessen
          </Link>
        </div>
      )}
    </>
  )
}
