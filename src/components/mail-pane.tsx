"use client"

import { useEffect, useRef, useState, type ReactNode } from "react"
import { Star } from "lucide-react"

import { markSeen, markStarred } from "@/app/(dashboard)/mail/actions"
import { DeleteButton, SpamButton } from "@/app/(dashboard)/mail/spam-button"
import {
  forwardHref,
  letterWhen,
  printenForwardHref,
  printenReplyHref,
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
  home = "office",
  back,
  children,
}: {
  letters: ListedLetter[]
  party: "from" | "to"
  empty: string
  initialUid?: string | null
  user?: MailboxUser
  list?: MailList
  office?: boolean
  home?: "office" | "printen"
  back?: string
  children?: ReactNode
}) {
  const [uid, setUid] = useState(initialUid)
  const [readIds, setReadIds] = useState<string[]>([])
  const [stars, setStars] = useState<Record<string, boolean>>({})
  const letter = letters.find((item) => item.uid === uid) ?? null
  function openLetter(rowUid: string, unread: boolean) {
    setUid(rowUid)
    if (!unread || !user) return
    setReadIds((ids) => (ids.includes(rowUid) ? ids : [...ids, rowUid]))
    const data = new FormData()
    data.set("box", user)
    data.set("folder", list)
    data.set("uid", rowUid)
    void markSeen(data)
  }
  const panelRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!uid || window.matchMedia("(min-width: 768px)").matches) return
    panelRef.current?.scrollIntoView({ block: "start", behavior: "smooth" })
  }, [uid])
  const label = party === "to" ? "Получатель" : "Отправитель"
  const replyLink =
    user && home === "printen" ? printenReplyHref(letter?.uid ?? "", list) : user ? replyHref(user, letter?.uid ?? "", list) : ""
  const forwardLink =
    user && home === "printen"
      ? printenForwardHref(letter?.uid ?? "", list)
      : user
        ? forwardHref(user, letter?.uid ?? "", list)
        : ""
  return (
    <div className="grid items-start gap-4 md:grid-cols-2">
      <div className="min-w-0 overflow-hidden rounded-lg border">
        <div className="hidden grid-cols-[1.75rem_minmax(0,1fr)_minmax(0,2fr)] gap-3 bg-muted/50 px-3 py-2 text-sm font-medium md:grid">
          <span className="sr-only">Важное</span>
          <span>{label}</span>
          <span>Тема</span>
        </div>
        {letters.length === 0 ? (
          <p className="px-3 py-4 text-sm text-muted-foreground">{empty}</p>
        ) : (
          letters.map((row) => {
            const selected = row.uid === letter?.uid
            const unread = row.unread && !readIds.includes(row.uid)
            const starred = row.uid in stars ? stars[row.uid] : row.starred
            const tone = selected
              ? "bg-muted"
              : unread
                ? "bg-zinc-200 hover:bg-zinc-300 dark:bg-zinc-700 dark:hover:bg-zinc-600"
                : "hover:bg-muted/60"
            return (
              <div
                key={row.uid}
                className={`flex items-start gap-1 border-t px-2 py-2 md:grid md:grid-cols-[1.75rem_minmax(0,1fr)_minmax(0,2fr)] md:gap-3 md:px-3 md:py-3 ${tone}`}
              >
                <button
                  type="button"
                  aria-pressed={starred}
                  aria-label={starred ? "Снять отметку важного" : "Отметить важным"}
                  onClick={() => {
                    const next = !starred
                    setStars((current) => ({ ...current, [row.uid]: next }))
                    if (!user) return
                    const data = new FormData()
                    data.set("box", user)
                    data.set("folder", list)
                    data.set("uid", row.uid)
                    data.set("starred", next ? "1" : "0")
                    void markStarred(data).then((ok) => {
                      if (!ok) setStars((current) => ({ ...current, [row.uid]: !next }))
                    })
                  }}
                  className="inline-flex size-7 shrink-0 items-center justify-center rounded-md hover:bg-muted"
                >
                  <Star
                    aria-hidden
                    className={`size-4 ${starred ? "fill-amber-400 text-amber-500" : "text-muted-foreground"}`}
                  />
                </button>
                <button
                  type="button"
                  onClick={() => openLetter(row.uid, row.unread)}
                  aria-current={selected ? "true" : undefined}
                  className="flex min-w-0 flex-1 flex-col items-start gap-1 text-left text-sm md:col-span-2 md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] md:items-start md:gap-3"
                >
                  <span className="order-2 flex w-full min-w-0 flex-col gap-0.5 md:order-1">
                    <span className={`truncate ${unread ? "font-semibold text-foreground" : "text-muted-foreground md:text-foreground"}`}>
                      {(party === "to" ? row.to : row.from) || "—"}
                    </span>
                    <span className="text-xs text-muted-foreground">{letterWhen(row.date)}</span>
                  </span>
                  <span className={`order-1 w-full break-words md:order-2 md:truncate ${unread ? "font-semibold" : "font-medium md:font-normal"}`}>
                    {row.subject || "—"}
                  </span>
                </button>
              </div>
            )
          })
        )}
      </div>
      <div ref={panelRef} className="flex min-w-0 flex-col gap-4">
        {letter ? (
          <article className="flex flex-col gap-3 rounded-lg border p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex flex-col gap-1">
                <h2 className="break-words text-base font-medium">{letter.subject || "без темы"}</h2>
                <p className="text-sm text-muted-foreground">
                  {party === "to" ? `Кому: ${letter.to || "—"}` : letter.from || "—"}
                </p>
                <p className="text-sm text-muted-foreground">{letterWhen(letter.date)}</p>
              </div>
              {office && user ? (
                <div className="flex flex-wrap items-center gap-3">
                  <a href={replyLink} className="text-sm underline">
                    Ответить
                  </a>
                  <a href={forwardLink} className="text-sm underline">
                    Переслать
                  </a>
                  <button type="button" onClick={() => setUid(null)} className="text-sm underline">
                    Закрыть
                  </button>
                  <SpamButton user={user} uid={letter.uid} list={list} back={back} />
                  <DeleteButton user={user} uid={letter.uid} list={list} back={back} />
                </div>
              ) : (
                <button type="button" onClick={() => setUid(null)} className="text-sm underline">
                  Закрыть
                </button>
              )}
            </div>
            <pre className="font-sans text-sm break-words whitespace-pre-wrap">{letter.body || "В письме нет текста."}</pre>
          </article>
        ) : children ? null : (
          <p className="rounded-lg border border-dashed px-4 py-8 text-sm text-muted-foreground">
            Нажмите на строку письма.
          </p>
        )}
        {children}
      </div>
    </div>
  )
}
