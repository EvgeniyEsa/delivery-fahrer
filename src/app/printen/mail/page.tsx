import type { Metadata } from "next"
import { connection } from "next/server"
import { redirect } from "next/navigation"
import { Suspense } from "react"

import { logoutPrinten } from "@/app/printen/actions"
import { MailRefresh } from "@/app/(dashboard)/mail/mail-refresh"
import { PrintenPortalNav } from "@/components/printen-portal-nav"
import { MailPane } from "@/components/mail-pane"
import { AMAZON_FORWARD_TO } from "@/lib/amazon-forward"
import {
  emptyInboxText,
  mailboxAddress,
  PRINTEN_MAILBOX,
} from "@/lib/mailbox"
import { loadLetters, loadMailbox } from "@/lib/mailbox-read"
import { hasOfficeSession } from "@/lib/office-session"
import { hasPrintenSession } from "@/lib/printen-session"

export const metadata: Metadata = {
  title: "Почта Тараса",
}

export default function PrintenMailPage({
  searchParams,
}: {
  searchParams: Promise<{ letter?: string | string[] }>
}) {
  return (
    <Suspense fallback={<p className="px-4 py-8 text-sm text-muted-foreground">Почта загружается…</p>}>
      <PrintenMail searchParams={searchParams} />
    </Suspense>
  )
}

async function PrintenMail({
  searchParams,
}: {
  searchParams: Promise<{ letter?: string | string[] }>
}) {
  await connection()
  if (!(await hasPrintenSession()) && !(await hasOfficeSession())) redirect("/printen")
  await searchParams
  const [view, letters] = await Promise.all([
    loadMailbox(PRINTEN_MAILBOX),
    loadLetters(PRINTEN_MAILBOX),
  ])
  const when = new Date(view.checkedAt).toLocaleString("ru-RU", { timeZone: "Europe/Berlin" })
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8">
      <MailRefresh />
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">Учёт Printen</h1>
          <p className="text-sm text-muted-foreground">{mailboxAddress(PRINTEN_MAILBOX)}</p>
        </div>
        <form action={logoutPrinten}>
          <button type="submit" className="text-sm text-muted-foreground">
            Выйти
          </button>
        </form>
      </div>
      <div className="flex flex-col gap-4 md:flex-row md:items-start md:gap-6">
        <PrintenPortalNav active="mail" />
        <div className="flex min-w-0 flex-1 flex-col gap-4">
          <p className="text-sm text-muted-foreground">
            Вся почта этого ящика. Копии писем Amazon уходят на {AMAZON_FORWARD_TO}.
          </p>
          <p
            className={
              view.banner.tone === "ok"
                ? "rounded-lg bg-muted px-4 py-3 text-sm"
                : "rounded-lg bg-destructive/10 px-4 py-3 text-sm"
            }
          >
            {view.banner.text}
          </p>
          <MailPane
            letters={letters ?? []}
            party="from"
            empty={letters ? emptyInboxText(view.sshOk, view.mxHere) : "Список писем не загрузился."}
          />
          <p className="text-sm text-muted-foreground">Обновлено {when}</p>
        </div>
      </div>
    </main>
  )
}
