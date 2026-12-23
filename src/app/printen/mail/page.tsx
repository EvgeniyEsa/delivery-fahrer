import type { Metadata } from "next"
import { connection } from "next/server"
import { redirect } from "next/navigation"
import { Suspense } from "react"

import { logoutPrinten } from "@/app/printen/actions"
import { ComposeForm } from "@/app/(dashboard)/mail/compose-form"
import { MailRefresh } from "@/app/(dashboard)/mail/mail-refresh"
import { PrintenPortalNav } from "@/components/printen-portal-nav"
import { MailIconBadge } from "@/components/mail-icon-badge"
import { MailPane } from "@/components/mail-pane"
import { AMAZON_FORWARD_TO } from "@/lib/amazon-forward"
import {
  emptyInboxText,
  forwardBody,
  forwardSubject,
  mailboxAddress,
  mailList,
  mailUid,
  printenComposeHref,
  printenMailQuery,
  PRINTEN_MAILBOX,
  replyAddress,
  replyBody,
  replySubject,
  type MailList,
} from "@/lib/mailbox"
import { loadMailAddressHints } from "@/lib/mail-address-hints-load"
import { loadConversation, loadOpenedLetter, openedMailboxView } from "@/lib/mailbox-read"
import { lettersForTaras, tarasUnreadCount } from "@/lib/printen-mail"
import { hasOfficeSession } from "@/lib/office-session"
import { hasPrintenSession } from "@/lib/printen-session"

export const metadata: Metadata = {
  title: "Почта Тараса",
}

export default function PrintenMailPage({
  searchParams,
}: {
  searchParams: Promise<{
    letter?: string | string[]
    folder?: string | string[]
    compose?: string | string[]
    forward?: string | string[]
  }>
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
  searchParams: Promise<{
    letter?: string | string[]
    folder?: string | string[]
    compose?: string | string[]
    forward?: string | string[]
  }>
}) {
  await connection()
  if (!(await hasPrintenSession()) && !(await hasOfficeSession())) redirect("/printen")
  const params = await searchParams
  const list = mailList(firstValue(params.folder))
  const composing = firstValue(params.compose) === "1"
  const forwarding = firstValue(params.forward) === "1"
  const letterId = mailUid(firstValue(params.letter))
  const [conversation, hints] = await Promise.all([
    loadConversation(PRINTEN_MAILBOX, process.env, list),
    composing ? loadMailAddressHints() : Promise.resolve([]),
  ])
  const view = await openedMailboxView(PRINTEN_MAILBOX, conversation, process.env)
  const letters = conversation ? lettersForTaras(conversation) : null
  const unread = conversation ? tarasUnreadCount(conversation) : null
  let opened = (letters ?? []).find((item) => item.uid === letterId && (item.folder ?? list) === list) ?? null
  if (composing && opened) {
    const openedLetter = await loadOpenedLetter(PRINTEN_MAILBOX, opened.uid, process.env, opened.folder ?? list)
    if (openedLetter.ok) opened = { ...opened, body: openedLetter.body, attachments: openedLetter.attachments, attachmentsPending: false }
  }
  const back = printenMailQuery(list)
  const when = new Date(view.checkedAt).toLocaleString("ru-RU", { timeZone: "Europe/Berlin" })
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8">
      <MailIconBadge counts={[unread]} scope="/printen/" />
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
            Только почта Тараса на {mailboxAddress(PRINTEN_MAILBOX)}. Остальная почта — в админке. Копии писем Amazon уходят на {AMAZON_FORWARD_TO}.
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
          <div className="flex flex-wrap items-center justify-between gap-3">
            <PrintenFolders list={list} />
            {composing ? (
              <a href={back} className="text-sm underline">
                Закрыть
              </a>
            ) : (
              <a
                href={printenComposeHref(list)}
                className="inline-flex h-8 items-center rounded-lg bg-primary px-2.5 text-sm font-medium text-primary-foreground"
              >
                Написать письмо
              </a>
            )}
          </div>
          <MailPane
            letters={letters ?? []}
            party={list === "sent" ? "to" : "from"}
            empty={
              letters
                ? list === "sent" && view.sshOk
                  ? "Отправленных писем пока нет."
                  : emptyInboxText(view.sshOk, view.mxHere)
                : "Список писем не загрузился."
            }
            initialUid={letterId}
            user={PRINTEN_MAILBOX}
            list={list}
            office
            home="printen"
            back={back}
          >
            {composing ? (
              <ComposeForm
                user={PRINTEN_MAILBOX}
                lockFrom
                back={back}
                to={opened && !forwarding ? replyAddress((opened.folder ?? list) === "sent" ? opened.to : opened.from) : ""}
                subject={opened ? (forwarding ? forwardSubject(opened.subject) : replySubject(opened.subject)) : ""}
                incoming={opened && !forwarding ? opened.body : ""}
                body={
                  opened
                    ? forwarding
                      ? forwardBody(opened.from, opened.date, opened.subject, opened.body)
                      : replyBody(opened.body)
                    : ""
                }
                hints={hints}
              />
            ) : null}
          </MailPane>
          <p className="text-sm text-muted-foreground">Обновлено {when}</p>
        </div>
      </div>
    </main>
  )
}

function PrintenFolders({ list }: { list: MailList }) {
  const items = [
    ["inbox", "Полученные"],
    ["sent", "Отправленные"],
  ] as const
  return (
    <nav className="flex flex-wrap gap-2" aria-label="Папки">
      {items.map(([name, label]) => {
        const selected = name === list
        return (
          <a
            key={name}
            href={printenMailQuery(name)}
            aria-current={selected ? "page" : undefined}
            className={
              selected
                ? "inline-flex items-center rounded-full bg-foreground px-3 py-1 text-sm text-background"
                : "inline-flex items-center rounded-full border px-3 py-1 text-sm"
            }
          >
            {label}
          </a>
        )
      })}
    </nav>
  )
}
