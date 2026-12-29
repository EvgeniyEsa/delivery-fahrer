import type { Metadata } from "next"
import { connection } from "next/server"
import { Suspense } from "react"

import { Skeleton } from "@/components/ui/skeleton"
import {
  composeHref,
  emptyInboxText,
  forwardBody,
  forwardSubject,
  MAILBOX_USERS,
  mailboxTabHref,
  mailList,
  mailUid,
  replyAddress,
  replyBody,
  replySubject,
  selectedMailbox,
  unreadBadge,
  type ListedLetter,
  type MailboxUser,
  type MailList,
  type MailView,
} from "@/lib/mailbox"
import { loadMailAddressHints } from "@/lib/mail-address-hints-load"
import { loadConversation, loadOpenedLetter, openedMailboxView, unreadCounts } from "@/lib/mailbox-read"

import { MailClose } from "@/components/mail-close"
import { MailIconBadge } from "@/components/mail-icon-badge"
import { MailOfficePane } from "@/components/mail-office-pane"
import { ComposeForm } from "./compose-form"
import { MailRefresh } from "./mail-refresh"

export const metadata: Metadata = {
  title: "Почта",
}

export default function MailPage({
  searchParams,
}: {
  searchParams: Promise<{
    box?: string | string[]
    compose?: string | string[]
    forward?: string | string[]
    letter?: string | string[]
    folder?: string | string[]
  }>
}) {
  return (
    <div className="fixed inset-0 z-50 flex flex-col gap-4 overflow-auto bg-background p-4 md:p-6" data-mail-overlay="">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <MailClose
            href="/dashboard"
            label="Закрыть почту"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border text-lg"
          >
            ←
          </MailClose>
          <div className="flex flex-col gap-1">
            <h1 className="text-2xl font-semibold tracking-tight">Почта</h1>
            <p className="text-sm text-muted-foreground">
              Полученные и отправленные письма ящиков broetli.com.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <MailRefresh />
          <MailClose
            href="/dashboard"
            label="Закрыть почту"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border text-lg"
          >
            ×
          </MailClose>
        </div>
      </div>
      <Suspense fallback={<MailFallback />}>
        <MailBoard searchParams={searchParams} />
      </Suspense>
    </div>
  )
}

function MailFallback() {
  return <Skeleton className="h-40 w-full" />
}

function firstValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value
}

async function MailBoard({
  searchParams,
}: {
  searchParams: Promise<{
    box?: string | string[]
    compose?: string | string[]
    forward?: string | string[]
    letter?: string | string[]
    folder?: string | string[]
  }>
}) {
  await connection()
  const params = await searchParams
  const user = selectedMailbox(firstValue(params.box))
  const list = mailList(firstValue(params.folder))
  const composing = firstValue(params.compose) === "1"
  const forwarding = firstValue(params.forward) === "1"
  const letterId = mailUid(firstValue(params.letter))
  const [counts, conversation, hints] = await Promise.all([
    unreadCounts(),
    loadConversation(user, process.env, list),
    composing ? loadMailAddressHints() : Promise.resolve([]),
  ])
  const view = await openedMailboxView(user, conversation, process.env)
  let letters = conversation ?? []
  const letter = letters.find((item) => item.uid === letterId && (item.folder ?? list) === list) ?? null
  if (composing && letter) {
    const openedLetter = await loadOpenedLetter(user, letter.uid, process.env, letter.folder ?? list)
    if (openedLetter.ok) {
      letters = letters.map((item) =>
        item.uid === letter.uid && (item.folder ?? list) === (letter.folder ?? list)
          ? { ...item, body: openedLetter.body, attachments: openedLetter.attachments, attachmentsPending: false }
          : item,
      )
    }
  }
  return (
    <MailList
      view={view}
      user={user}
      list={list}
      counts={counts}
      composing={composing}
      forwarding={forwarding}
      letters={letters}
      letterId={letterId}
      hints={hints}
    />
  )
}

function MailTabs({
  user,
  counts,
}: {
  user: MailboxUser
  counts: Record<MailboxUser, number | null>
}) {
  return (
    <nav className="flex flex-wrap gap-2" aria-label="Ящики">
      {MAILBOX_USERS.map((name) => {
        const selected = name === user
        return (
          <a
            key={name}
            href={mailboxTabHref(name)}
            aria-current={selected ? "page" : undefined}
            className={
              selected
                ? "inline-flex items-center gap-2 rounded-full bg-foreground px-3 py-1.5 text-sm text-background"
                : "inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm"
            }
          >
            <span>{name}</span>
            <span
              className={
                selected
                  ? "rounded-full bg-background/15 px-1.5 text-xs"
                  : "rounded-full bg-muted px-1.5 text-xs"
              }
              aria-label={`${unreadBadge(counts[name])} непрочитанных`}
            >
              {unreadBadge(counts[name])}
            </span>
          </a>
        )
      })}
    </nav>
  )
}

function FolderButtons({ user, list }: { user: MailboxUser; list: MailList }) {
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
            href={mailboxTabHref(user, name)}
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

function MailList({
  view,
  user,
  list,
  counts,
  composing,
  forwarding,
  letters,
  letterId,
  hints,
}: {
  view: MailView
  user: MailboxUser
  list: MailList
  counts: Record<MailboxUser, number | null>
  composing: boolean
  forwarding: boolean
  letters: ListedLetter[]
  letterId: string | null
  hints: Awaited<ReturnType<typeof loadMailAddressHints>>
}) {
  const when = new Date(view.checkedAt).toLocaleString("ru-RU", { timeZone: "Europe/Berlin" })
  const letter = letters.find((item) => item.uid === letterId && (item.folder ?? list) === list) ?? null
  return (
    <div className="flex flex-col gap-4" data-mail-layout="">
      <MailIconBadge counts={MAILBOX_USERS.map((name) => counts[name])} scope="/mail/" />
      <div className="grid gap-4 lg:grid-cols-[14rem_minmax(0,1fr)]">
        <aside data-mail-folders="" className="flex flex-col gap-3">
          <MailTabs user={user} counts={counts} />
          <FolderButtons user={user} list={list} />
          {composing ? (
            <a href={mailboxTabHref(user, list)} className="text-sm underline">
              Закрыть
            </a>
          ) : (
            <a href={composeHref(user, list)} className="inline-flex h-8 items-center rounded-lg bg-primary px-2.5 text-sm font-medium text-primary-foreground">
              Написать письмо
            </a>
          )}
        </aside>
        <div className="flex min-w-0 flex-col gap-3" data-mail-list="" data-mail-preview="">
          <p
            className={
              view.banner.tone === "ok"
                ? "rounded-lg bg-muted px-4 py-3 text-sm"
                : "rounded-lg bg-destructive/10 px-4 py-3 text-sm"
            }
          >
            {view.banner.text}
          </p>
          <MailOfficePane
            letters={letters}
            empty={list === "sent" && view.sshOk ? "Отправленных писем пока нет." : emptyInboxText(view.sshOk, view.mxHere)}
            initialUid={letterId}
            user={user}
            list={list}
          >
            {composing ? (
              <ComposeForm
                user={user}
                to={letter && !forwarding ? replyAddress((letter.folder ?? list) === "sent" ? letter.to : letter.from) : ""}
                subject={letter ? (forwarding ? forwardSubject(letter.subject) : replySubject(letter.subject)) : ""}
                incoming={letter && !forwarding ? letter.body : ""}
                body={
                  letter
                    ? forwarding
                      ? forwardBody(letter.from, letter.date, letter.subject, letter.body)
                      : replyBody(letter.body)
                    : ""
                }
                hints={hints}
              />
            ) : null}
          </MailOfficePane>
          <p className="text-sm text-muted-foreground">Обновлено {when}</p>
        </div>
      </div>
    </div>
  )
}
