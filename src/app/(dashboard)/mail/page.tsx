import type { Metadata } from "next"
import { connection } from "next/server"
import { Suspense } from "react"

import { Card, CardContent } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import {
  emptyInboxText,
  MAILBOX_USERS,
  mailboxTabHref,
  selectedMailbox,
  unreadBadge,
  type MailboxUser,
  type MailState,
  type MailView,
} from "@/lib/mailbox"
import { loadMailbox, unreadCounts } from "@/lib/mailbox-read"

export const metadata: Metadata = {
  title: "Почта",
}

const PLACE: Record<MailState, string> = {
  pending: "новое, ещё не открывали",
  seen: "уже забрано",
  stuck: "застряло при записи",
  writing: "ещё записывается",
  broken: "файл повреждён",
}

export default function MailPage({
  searchParams,
}: {
  searchParams: Promise<{ box?: string | string[] }>
}) {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">Почта</h1>
          <p className="text-sm text-muted-foreground">
            Входящие ящиков broetli.com. Страница только читает почту и ничего на сервере не меняет.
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
  searchParams: Promise<{ box?: string | string[] }>
}) {
  const user = selectedMailbox(firstBox(await searchParams))
  return (
    <a href={mailboxTabHref(user)} className="text-sm underline">
      Обновить
    </a>
  )
}

function MailFallback() {
  return <Skeleton className="h-40 w-full" />
}

function firstBox(params: { box?: string | string[] }): string | undefined {
  return Array.isArray(params.box) ? params.box[0] : params.box
}

async function MailBoard({
  searchParams,
}: {
  searchParams: Promise<{ box?: string | string[] }>
}) {
  await connection()
  const user = selectedMailbox(firstBox(await searchParams))
  const [view, counts] = await Promise.all([loadMailbox(user), unreadCounts()])
  return <MailList view={view} user={user} counts={counts} />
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
}: {
  view: MailView
  user: MailboxUser
  counts: Record<MailboxUser, number | null>
}) {
  const when = new Date(view.checkedAt).toLocaleString("ru-RU", { timeZone: "Europe/Berlin" })
  return (
    <div className="flex flex-col gap-4">
      <MailTabs user={user} counts={counts} />
      <p
        className={
          view.banner.tone === "ok"
            ? "rounded-lg bg-muted px-4 py-3 text-sm"
            : "rounded-lg bg-destructive/10 px-4 py-3 text-sm"
        }
      >
        {view.banner.text}
      </p>
      <div className="grid gap-3 md:grid-cols-3">
        <Card>
          <CardContent className="pt-6 text-sm">
            <p className="text-muted-foreground">Ящик</p>
            <p>{view.mailbox}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6 text-sm">
            <p className="text-muted-foreground">Папка писем</p>
            <p>{view.maildir}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6 text-sm">
            <p className="text-muted-foreground">Новые / забранные / запись</p>
            <p>{view.folderLine}</p>
          </CardContent>
        </Card>
      </div>
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left">
            <tr>
              <th className="px-3 py-2 font-medium">Отправитель</th>
              <th className="px-3 py-2 font-medium">Тема</th>
              <th className="px-3 py-2 font-medium">Дата</th>
              <th className="px-3 py-2 font-medium">Где лежит</th>
            </tr>
          </thead>
          <tbody>
            {view.rows.length === 0 ? (
              <tr>
                <td className="px-3 py-4 text-muted-foreground" colSpan={4}>
                  {emptyInboxText(view.sshOk, view.mxHere)}
                </td>
              </tr>
            ) : (
              view.rows.map((row, index) => {
                const warn = row.state === "stuck" || row.state === "broken" || row.state === "writing"
                return (
                  <tr key={`${row.folder}-${index}`} className="border-t align-top">
                    <td className="px-3 py-2">{row.from || "—"}</td>
                    <td className="px-3 py-2">{row.subject || "—"}</td>
                    <td className="px-3 py-2">{row.date || "—"}</td>
                    <td className="px-3 py-2">
                      <span className={warn ? "rounded-full bg-destructive/15 px-2 py-0.5" : "rounded-full bg-muted px-2 py-0.5"}>
                        {PLACE[row.state]}
                      </span>
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>
      <p className="text-sm text-muted-foreground">Обновлено {when}</p>
    </div>
  )
}
