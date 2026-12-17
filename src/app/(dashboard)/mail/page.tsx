import type { Metadata } from "next"
import { connection } from "next/server"
import { Suspense } from "react"

import { Skeleton } from "@/components/ui/skeleton"
import {
  composeHref,
  emptyInboxText,
  MAILBOX_USERS,
  mailboxTabHref,
  selectedMailbox,
  unreadBadge,
  type MailboxUser,
  type MailView,
} from "@/lib/mailbox"
import { loadMailbox, unreadCounts } from "@/lib/mailbox-read"

import { ComposeForm } from "./compose-form"

export const metadata: Metadata = {
  title: "Почта",
}

export default function MailPage({
  searchParams,
}: {
  searchParams: Promise<{ box?: string | string[]; compose?: string | string[] }>
}) {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">Почта</h1>
          <p className="text-sm text-muted-foreground">
            Входящие ящиков broetli.com.
          </p>
        </div>
        <Suspense fallback={null}>
          <RefreshLink searchParams={searchParams} />
        </Suspense>
      </div>
      <Suspense fallback={<MailFallback />}>
        <MailBoard searchParams={searchParams} />
      </Suspense>
    </div>
  )
}

async function RefreshLink({
  searchParams,
}: {
  searchParams: Promise<{ box?: string | string[]; compose?: string | string[] }>
}) {
  const params = await searchParams
  const user = selectedMailbox(firstValue(params.box))
  return (
    <a href={mailboxTabHref(user)} className="text-sm underline">
      Обновить
    </a>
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
  searchParams: Promise<{ box?: string | string[]; compose?: string | string[] }>
}) {
  await connection()
  const params = await searchParams
  const user = selectedMailbox(firstValue(params.box))
  const composing = firstValue(params.compose) === "1"
  const [view, counts] = await Promise.all([loadMailbox(user), unreadCounts()])
  return <MailList view={view} user={user} counts={counts} composing={composing} />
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

function MailList({
  view,
  user,
  counts,
  composing,
}: {
  view: MailView
  user: MailboxUser
  counts: Record<MailboxUser, number | null>
  composing: boolean
}) {
  const when = new Date(view.checkedAt).toLocaleString("ru-RU", { timeZone: "Europe/Berlin" })
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <MailTabs user={user} counts={counts} />
        {composing ? (
          <a href={mailboxTabHref(user)} className="text-sm underline">
            Закрыть
          </a>
        ) : (
          <a href={composeHref(user)} className="inline-flex h-8 items-center rounded-lg bg-primary px-2.5 text-sm font-medium text-primary-foreground">
            Написать письмо
          </a>
        )}
      </div>
      {composing ? <ComposeForm user={user} /> : null}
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
                <tr key={`${row.folder}-${index}`} className="border-t align-top">
                  <td className="px-3 py-2">{row.from || "—"}</td>
                  <td className="px-3 py-2">{row.subject || "—"}</td>
                  <td className="px-3 py-2">{row.date || "—"}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <p className="text-sm text-muted-foreground">Обновлено {when}</p>
    </div>
  )
}
