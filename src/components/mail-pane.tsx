"use client"

import { useEffect, useRef, useState, type ReactNode } from "react"
import { Star } from "lucide-react"

import { markSeen, markStarred, translateLetter } from "@/app/(dashboard)/mail/actions"
import { DeleteButton, SpamButton } from "@/app/(dashboard)/mail/spam-button"
import {
  groupLettersByCorrespondent,
  groupLettersByDay,
  letterClock,
  letterNeedsExpand,
  letterPreview,
  letterStamp,
} from "@/lib/mail-chronology"
import {
  forwardHref,
  printenForwardHref,
  printenReplyHref,
  replyHref,
  type ListedLetter,
  type MailboxUser,
  type MailList,
} from "@/lib/mailbox"

const THREAD_ACCENTS = [
  "border-l-sky-600 bg-sky-50",
  "border-l-amber-600 bg-amber-50",
  "border-l-emerald-600 bg-emerald-50",
  "border-l-violet-600 bg-violet-50",
  "border-l-rose-600 bg-rose-50",
  "border-l-teal-600 bg-teal-50",
] as const

function threadAccent(index: number) {
  return THREAD_ACCENTS[index % THREAD_ACCENTS.length]
}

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
  const [translation, setTranslation] = useState<{ uid: string; subject: string; body: string } | null>(null)
  const [showTranslation, setShowTranslation] = useState(false)
  const [translating, setTranslating] = useState(false)
  const [translateError, setTranslateError] = useState("")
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
    setShowTranslation(false)
    setTranslateError("")
    setTranslating(false)
  }, [uid])
  useEffect(() => {
    if (!uid || window.matchMedia("(min-width: 768px)").matches) return
    panelRef.current?.scrollIntoView({ block: "start", behavior: "smooth" })
  }, [uid])
  const russian = translation?.uid === letter?.uid ? translation : null
  async function translateOpen() {
    if (!letter) return
    if (showTranslation && russian) {
      setShowTranslation(false)
      return
    }
    if (russian) {
      setShowTranslation(true)
      setTranslateError("")
      return
    }
    setTranslating(true)
    setTranslateError("")
    const result = await translateLetter({ subject: letter.subject, body: letter.body })
    setTranslating(false)
    if (!result.ok) {
      setTranslateError(result.error)
      return
    }
    setTranslation({ uid: letter.uid, subject: result.subject, body: result.body })
    setShowTranslation(true)
  }
  const threads = groupLettersByCorrespondent(letters, party)
  return (
    <div ref={panelRef} className="flex flex-col gap-4">
      {children}
      <div className="min-w-0 rounded-lg border px-3 py-4 md:px-5">
        {letters.length === 0 ? (
          <p className="px-1 py-2 text-sm text-muted-foreground">{empty}</p>
        ) : (
          <div className="flex flex-col gap-4">
            {threads.map((thread, index) => (
              <section
                key={thread.key}
                className={`flex flex-col gap-4 rounded-md border-l-4 px-3 py-3 ${threadAccent(index)}`}
              >
                <h2 className="text-sm font-medium">{thread.label}</h2>
                {groupLettersByDay(thread.letters).map((group) => (
                  <div key={group.key} className="flex flex-col gap-3">
                    <h3 className="text-xs text-muted-foreground">{group.label}</h3>
                    <ol className="relative flex flex-col gap-4 border-l border-neutral-300 pl-5">
                  {group.letters.map((row) => {
                    const stamp = letterStamp(row.at, row.date)
                    const unread = row.unread && !readIds.includes(row.uid)
                    const starred = row.uid in stars ? stars[row.uid] : row.starred
                    const open = row.uid === uid
                    const long = letterNeedsExpand(row.body)
                    const shown = open && showTranslation && translation?.uid === row.uid ? translation.body : row.body
                    const body = !long || open ? shown || "В письме нет текста." : letterPreview(row.body)
                    const who = (party === "to" ? row.to : row.from) || "—"
                    const replyLink =
                      user && home === "printen"
                        ? printenReplyHref(row.uid, list)
                        : user
                          ? replyHref(user, row.uid, list)
                          : ""
                    const forwardLink =
                      user && home === "printen"
                        ? printenForwardHref(row.uid, list)
                        : user
                          ? forwardHref(user, row.uid, list)
                          : ""
                    return (
                      <li key={row.uid} className="relative">
                        <span
                          aria-hidden
                          className={`absolute top-1.5 -left-[1.45rem] size-2.5 rounded-full border ${
                            unread ? "border-neutral-950 bg-neutral-950" : "border-neutral-400 bg-white"
                          }`}
                        />
                        <div className="flex items-start justify-between gap-3">
                          <div
                            role="button"
                            tabIndex={0}
                            onClick={() => {
                              if (window.getSelection()?.toString()) return
                              openLetter(row.uid, row.unread)
                            }}
                            onKeyDown={(event) => {
                              if (event.key !== "Enter" && event.key !== " ") return
                              event.preventDefault()
                              openLetter(row.uid, row.unread)
                            }}
                            aria-expanded={long ? open : undefined}
                            className="min-w-0 flex-1 cursor-pointer text-left text-sm select-text"
                          >
                            <span className={`block break-words select-text ${unread ? "font-semibold" : "font-medium"}`}>
                              {who}
                            </span>
                            <span className={`mt-0.5 block break-words select-text ${unread ? "font-semibold" : ""}`}>
                              {row.subject || "без темы"}
                            </span>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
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
                              className="inline-flex size-7 items-center justify-center rounded-md hover:bg-muted"
                            >
                              <Star
                                aria-hidden
                                className={`size-4 ${starred ? "fill-amber-400 text-amber-500" : "text-muted-foreground"}`}
                              />
                            </button>
                            <span className="w-12 text-right text-xs tabular-nums text-muted-foreground">
                              {letterClock(stamp)}
                            </span>
                          </div>
                        </div>
                        <pre className="mt-2 font-sans text-sm break-words whitespace-pre-wrap select-text text-muted-foreground">
                          {body}
                        </pre>
                        {long ? (
                          <button
                            type="button"
                            onClick={() => (open ? setUid(null) : openLetter(row.uid, row.unread))}
                            className="mt-2 text-sm underline"
                          >
                            {open ? "Свернуть" : "Раскрыть"}
                          </button>
                        ) : null}
                        {open ? (
                          <div className="mt-2 flex flex-wrap items-center gap-3">
                            <button
                              type="button"
                              disabled={translating}
                              onClick={() => void translateOpen()}
                              className="text-sm underline disabled:opacity-60"
                            >
                              {showTranslation && translation?.uid === row.uid
                                ? "Оригинал"
                                : translating
                                  ? "Переводим…"
                                  : "Перевести"}
                            </button>
                            {office && user ? (
                              <>
                                <a href={replyLink} className="text-sm underline">
                                  Ответить
                                </a>
                                <a href={forwardLink} className="text-sm underline">
                                  Переслать
                                </a>
                                <SpamButton user={user} uid={row.uid} list={list} back={back} />
                                <DeleteButton user={user} uid={row.uid} list={list} back={back} />
                              </>
                            ) : null}
                            {!long ? (
                              <button type="button" onClick={() => setUid(null)} className="text-sm underline">
                                Закрыть
                              </button>
                            ) : null}
                          </div>
                        ) : null}
                        {open && translateError ? (
                          <p className="mt-2 text-sm text-destructive">{translateError}</p>
                        ) : null}
                        {open && showTranslation && translation?.uid === row.uid ? (
                          <p className="mt-1 text-xs text-muted-foreground">Перевод на русский</p>
                        ) : null}
                      </li>
                    )
                  })}
                    </ol>
                  </div>
                ))}
              </section>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
