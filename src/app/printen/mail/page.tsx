import type { Metadata } from "next"
import { connection } from "next/server"
import { redirect } from "next/navigation"
import { Suspense } from "react"

import { logoutPrinten } from "@/app/printen/actions"
import { MailRefresh } from "@/app/(dashboard)/mail/mail-refresh"
import { PrintenPortalNav } from "@/components/printen-portal-nav"
import { AMAZON_FORWARD_TO } from "@/lib/amazon-forward"
import {
  emptyInboxText,
  mailboxAddress,
  mailUid,
  PRINTEN_MAILBOX,
  printenMailHref,
} from "@/lib/mailbox"
import { loadMailbox, readLetter } from "@/lib/mailbox-read"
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

function firstValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value
}

async function PrintenMail({
  searchParams,
}: {
  searchParams: Promise<{ letter?: string | string[] }>
}) {
  await connection()
  if (!(await hasPrintenSession()) && !(await hasOfficeSession())) redirect("/printen")
  const letterId = mailUid(firstValue((await searchParams).letter))
  const [view, opened] = await Promise.all([
    loadMailbox(PRINTEN_MAILBOX),
    letterId ? readLetter(PRINTEN_MAILBOX, letterId) : Promise.resolve(null),
  ])
  const when = new Date(view.checkedAt).toLocaleString("ru-RU", { timeZone: "Europe/Berlin" })
  const letter = opened?.ok ? opened.letter : null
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
      <div className="flex items-start gap-6">
        <PrintenPortalNav active="mail" />
        <div className="flex min-w-0 flex-1 flex-col gap-4">
          <p className="text-sm text-muted-foreground">
            Вся почта этого ящика. Копии писем Amazon уходят на {AMAZON_FORWARD_TO}.
          </p>
          {letter ? (
            <article className="flex flex-col gap-3 rounded-lg border p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex flex-col gap-1">
                  <h2 className="text-base font-medium">{letter.subject || "без темы"}</h2>
                  <p className="text-sm text-muted-foreground">{letter.from || "—"}</p>
                  <p className="text-sm text-muted-foreground">{letter.date || "—"}</p>
                </div>
                <a href={printenMailHref()} className="text-sm underline">
                  К списку
                </a>
              </div>
              <pre className="whitespace-pre-wrap font-sans text-sm">{letter.body || "В письме нет текста."}</pre>
            </article>
          ) : null}
          {opened && !opened.ok ? <p className="text-sm text-destructive">{opened.error}</p> : null}
          <p
            className={
              view.banner.tone === "ok"
                ? "rounded-lg bg-muted px-4 py-3 text-sm"
                : "rounded-lg bg-destructive/10 px-4 py-3 text-sm"
            }
          >
            {view.banner.text}
          </p>
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-left">
                <tr>
                  <th className="px-3 py-2 font-medium">Отправитель</th>
                  <th className="px-3 py-2 font-medium">Тема</th>
                  <th className="px-3 py-2 font-medium">Дата</th>
                </tr>
              </thead>
              <tbody>
                {view.rows.length === 0 ? (
                  <tr>
                    <td className="px-3 py-4 text-muted-foreground" colSpan={3}>
                      {emptyInboxText(view.sshOk, view.mxHere)}
                    </td>
                  </tr>
                ) : (
                  view.rows.map((row, index) => (
                    <tr key={row.uid || `${row.folder}-${index}`} className="border-t align-top">
                      <td className="px-3 py-2">{row.from || "—"}</td>
                      <td className="px-3 py-2">
                        {row.uid ? (
                          <a href={printenMailHref(row.uid)} className="underline">
                            {row.subject || "—"}
                          </a>
                        ) : (
                          row.subject || "—"
                        )}
                      </td>
                      <td className="px-3 py-2">{row.date || "—"}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <p className="text-sm text-muted-foreground">Обновлено {when}</p>
        </div>
      </div>
    </main>
  )
}
