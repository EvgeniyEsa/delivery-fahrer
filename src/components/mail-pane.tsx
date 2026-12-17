"use client"

import { useState, type ReactNode } from "react"

import { DeleteButton, SpamButton } from "@/app/(dashboard)/mail/spam-button"
import {
  forwardHref,
  letterWhen,
  replyHref,
  type ListedLetter,
  type MailboxUser,
  type MailList,
} from "@/lib/mailbox"

export function MailPane({
  letters,
  party,
  empty,
  initialUid = null,
  user,
  list = "inbox",
  office = false,
  children,
}: {
  letters: ListedLetter[]
  party: "from" | "to"
  empty: string
  initialUid?: string | null
  user?: MailboxUser
  list?: MailList
  office?: boolean
  children?: ReactNode
}) {
  const [uid, setUid] = useState(initialUid)
  const letter = letters.find((item) => item.uid === uid) ?? null
  const label = party === "to" ? "Получатель" : "Отправитель"
  return (
    <div className="grid items-start gap-4 md:grid-cols-2">
      <div className="min-w-0 overflow-hidden rounded-lg border">
        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_auto] gap-3 bg-muted/50 px-3 py-2 text-sm font-medium">
          <span>{label}</span>
          <span>Тема</span>
          <span>Дата</span>
        </div>
        {letters.length === 0 ? (
          <p className="px-3 py-4 text-sm text-muted-foreground">{empty}</p>
        ) : (
          letters.map((row) => {
            const selected = row.uid === letter?.uid
            return (
              <button
                key={row.uid}
                type="button"
                onClick={() => setUid(row.uid)}
                aria-current={selected ? "true" : undefined}
                className={`grid w-full grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_auto] gap-3 border-t px-3 py-3 text-left text-sm ${selected ? "bg-muted" : "hover:bg-muted/60"}`}
              >
                <span className="truncate">{(party === "to" ? row.to : row.from) || "—"}</span>
                <span className="truncate">{row.subject || "—"}</span>
                <span className="whitespace-nowrap text-muted-foreground">{letterWhen(row.date)}</span>
              </button>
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
                  {party === "to" ? `Кому: ${letter.to || "—"}` : letter.from || "—"}
                </p>
                <p className="text-sm text-muted-foreground">{letterWhen(letter.date)}</p>
              </div>
              {office && user ? (
                <div className="flex flex-wrap items-center gap-3">
                  <a href={replyHref(user, letter.uid, list)} className="text-sm underline">
                    Ответить
                  </a>
                  <a href={forwardHref(user, letter.uid, list)} className="text-sm underline">
                    Переслать
                  </a>
                  <button type="button" onClick={() => setUid(null)} className="text-sm underline">
                    Закрыть
                  </button>
                  <SpamButton user={user} uid={letter.uid} list={list} />
                  <DeleteButton user={user} uid={letter.uid} list={list} />
                </div>
              ) : (
                <button type="button" onClick={() => setUid(null)} className="text-sm underline">
                  Закрыть
                </button>
              )}
            </div>
            <pre className="whitespace-pre-wrap font-sans text-sm">{letter.body || "В письме нет текста."}</pre>
          </article>
        ) : children ? null : (
          <p className="rounded-lg border border-dashed px-4 py-8 text-sm text-muted-foreground">
            Нажмите на строку письма. Оно откроется справа.
          </p>
        )}
        {children}
      </div>
    </div>
  )
}
