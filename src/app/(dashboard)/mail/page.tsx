import type { Metadata } from "next"
import { connection } from "next/server"
import { Suspense } from "react"

import { Skeleton } from "@/components/ui/skeleton"
import {
  composeHref,
  emptyInboxText,
  forwardBody,
  forwardHref,
  forwardSubject,
  letterHref,
  MAILBOX_USERS,
  mailboxTabHref,
  mailList,
  mailUid,
  replyAddress,
  replyBody,
  replyHref,
  replySubject,
  selectedMailbox,
  unreadBadge,
  type MailboxUser,
  type MailList,
  type MailView,
} from "@/lib/mailbox"
import { loadMailbox, readLetter, unreadCounts } from "@/lib/mailbox-read"

import { ComposeForm } from "./compose-form"
import { MailRefresh } from "./mail-refresh"
import { DeleteButton, SpamButton } from "./spam-button"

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
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">Почта</h1>
          <p className="text-sm text-muted-foreground">
            Полученные и отправленные письма ящиков broetli.com.
          </p>
        </div>
        <MailRefresh />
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
  const [view, counts, opened] = await Promise.all([
    loadMailbox(user, process.env, list),
    unreadCounts(),
    letterId ? readLetter(user, letterId, process.env, list) : Promise.resolve(null),
  ])
  return (
    <MailList
      view={view}
      user={user}
      list={list}
      counts={counts}
      composing={composing}
      forwarding={forwarding}
      opened={opened}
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
  opened,
}: {
  view: MailView
  user: MailboxUser
  list: MailList
  counts: Record<MailboxUser, number | null>
  composing: boolean
  forwarding: boolean
  opened: Awaited<ReturnType<typeof readLetter>> | null
}) {
  const when = new Date(view.checkedAt).toLocaleString("ru-RU", { timeZone: "Europe/Berlin" })
  const letter = opened?.ok ? opened.letter : null
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <MailTabs user={user} counts={counts} />
        {composing ? (
          <a href={mailboxTabHref(user, list)} className="text-sm underline">
            Закрыть
          </a>
        ) : (
          <a href={composeHref(user, list)} className="inline-flex h-8 items-center rounded-lg bg-primary px-2.5 text-sm font-medium text-primary-foreground">
            Написать письмо
          </a>
        )}
      </div>
      <FolderButtons user={user} list={list} />
      <p
        className={
          view.banner.tone === "ok"
            ? "rounded-lg bg-muted px-4 py-3 text-sm"
            : "rounded-lg bg-destructive/10 px-4 py-3 text-sm"
        }
      >
        {view.banner.text}
      </p>
      <div className="grid items-start gap-4 md:grid-cols-2">
        <div className="min-w-0 overflow-hidden rounded-lg border">
          <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_auto] gap-3 bg-muted/50 px-3 py-2 text-sm font-medium">
            <span>{list === "sent" ? "Получатель" : "Отправитель"}</span>
            <span>Тема</span>
            <span>Дата</span>
          </div>
          {view.rows.length === 0 ? (
            <p className="px-3 py-4 text-sm text-muted-foreground">
              {list === "sent" && view.sshOk ? "Отправленных писем пока нет." : emptyInboxText(view.sshOk, view.mxHere)}
            </p>
          ) : (
            view.rows.map((row, index) => {
              const party = (list === "sent" ? row.to : row.from) || "—"
              const subject = row.subject || "—"
              const date = row.date || "—"
              const selected = letter?.uid === row.uid
              const className = `grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_auto] gap-3 border-t px-3 py-3 text-sm ${selected ? "bg-muted" : "hover:bg-muted/60"}`
              if (!row.uid) {
                return (
                  <div key={`${row.folder}-${index}`} className={className}>
                    <span className="truncate">{party}</span>
                    <span className="truncate">{subject}</span>
                    <span className="whitespace-nowrap text-muted-foreground">{date}</span>
                  </div>
                )
              }
              return (
                <a
                  key={row.uid}
                  href={letterHref(user, row.uid, list)}
                  aria-current={selected ? "true" : undefined}
                  className={className}
                >
                  <span className="truncate">{party}</span>
                  <span className="truncate">{subject}</span>
                  <span className="whitespace-nowrap text-muted-foreground">{date}</span>
                </a>
              )
            })
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          {letter ? (
            <article className="flex flex-col gap-3 rounded-lg border p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex flex-col gap-1">
                  <h2 className="text-base font-medium">{letter.subject || "без темы"}</h2>
                  <p className="text-sm text-muted-foreground">
                    {list === "sent" ? `Кому: ${letter.to || "—"}` : letter.from || "—"}
                  </p>
                  <p className="text-sm text-muted-foreground">{letter.date || "—"}</p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <a href={replyHref(user, letter.uid, list)} className="text-sm underline">
                    Ответить
                  </a>
                  <a href={forwardHref(user, letter.uid, list)} className="text-sm underline">
                    Переслать
                  </a>
                  <a href={mailboxTabHref(user, list)} className="text-sm underline">
                    Закрыть
                  </a>
                  <SpamButton user={user} uid={letter.uid} list={list} />
                  <DeleteButton user={user} uid={letter.uid} list={list} />
                </div>
              </div>
              <pre className="whitespace-pre-wrap font-sans text-sm">{letter.body || "В письме нет текста."}</pre>
            </article>
          ) : null}
          {opened && !opened.ok ? <p className="text-sm text-destructive">{opened.error}</p> : null}
          {composing ? (
            <ComposeForm
              user={user}
              to={letter && !forwarding ? replyAddress(list === "sent" ? letter.to : letter.from) : ""}
              subject={letter ? (forwarding ? forwardSubject(letter.subject) : replySubject(letter.subject)) : ""}
              body={
                letter
                  ? forwarding
                    ? forwardBody(letter.from, letter.date, letter.subject, letter.body)
                    : replyBody(letter.body)
                  : ""
              }
            />
          ) : null}
          {!letter && !composing ? (
            <p className="rounded-lg border border-dashed px-4 py-8 text-sm text-muted-foreground">
              Нажмите на строку письма. Оно откроется справа.
            </p>
          ) : null}
        </div>
      </div>
      <p className="text-sm text-muted-foreground">Обновлено {when}</p>
    </div>
  )
}
