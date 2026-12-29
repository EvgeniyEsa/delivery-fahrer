import { connection } from "next/server"
import { Suspense } from "react"

import { requestOfficeReset } from "@/app/office/forgot/actions"
import { ResetRequestForm } from "@/components/password-reset-forms"
import { officeLoginHref, officeLoginNext } from "@/lib/office-mail-return"

export default function OfficeForgotPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>
}) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-4 py-10">
      <Suspense fallback={<p className="text-muted-foreground">Passwort vergessen</p>}>
        <Forgot searchParams={searchParams} />
      </Suspense>
    </main>
  )
}

async function Forgot({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>
}) {
  await connection()
  const params = await searchParams
  const next = officeLoginNext(params.next)
  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">Passwort vergessen</h1>
        <p className="text-sm text-muted-foreground">
          Sie bekommen einen Link für ein neues Passwort. Das alte Passwort steht nicht in der E-Mail.
        </p>
      </div>
      <ResetRequestForm
        action={requestOfficeReset}
        emailLabel="E-Mail"
        button="Link senden"
        pendingLabel="Wird gesendet…"
        sentText="Der Link ist unterwegs. Er gilt 30 Minuten."
        backHref={officeLoginHref(next)}
        backLabel="Zur Anmeldung"
      />
    </>
  )
}
