import { connection } from "next/server"
import { Suspense } from "react"

import { requestB2bReset } from "@/app/order/forgot/actions"
import { ResetRequestForm } from "@/components/password-reset-forms"

export default function OrderForgotPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>
}) {
  return (
    <Suspense fallback={<main className="mx-auto w-full max-w-lg px-4 py-8">…</main>}>
      <ForgotBody searchParams={searchParams} />
    </Suspense>
  )
}

async function ForgotBody({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>
}) {
  await connection()
  const params = await searchParams
  const next = Array.isArray(params.next) ? params.next[0] ?? "" : params.next ?? ""
  const backHref = next ? `/order/login?next=${encodeURIComponent(next)}` : "/order/login"
  return (
    <main className="mx-auto flex w-full max-w-lg flex-col gap-6 px-4 py-8">
      <header className="flex flex-col gap-1">
        <img src="/brand/brotli.png" alt="Brötli" className="h-12 w-auto self-start" />
        <h1 className="mt-4 text-3xl font-semibold tracking-tight">Passwort vergessen</h1>
        <p className="text-sm text-muted-foreground">
          Sie bekommen einen Link für ein neues Passwort. Das alte Passwort steht nicht in der E-Mail.
        </p>
      </header>
      <ResetRequestForm
        action={requestB2bReset}
        emailLabel="E-Mail"
        button="Link senden"
        pendingLabel="…"
        sentText="Der Link ist unterwegs. Er gilt 30 Minuten."
        backHref={backHref}
        backLabel="Zur Anmeldung"
      />
    </main>
  )
}
