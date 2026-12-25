"use client"

import { useEffect, useRef, useState, type ReactNode } from "react"
import { Star } from "lucide-react"

import { loadLetterAttachments, markSeen, markStarred, openLetterBody, saveMailAttachmentToFinance, translateLetter } from "@/app/(dashboard)/mail/actions"
import { DeleteButton, GelesenButton, SpamButton } from "@/app/(dashboard)/mail/spam-button"
import {
  groupConversation,
  groupLettersByDay,
  letterClock,
  letterFolder,
  letterKey,
  letterNeedsExpand,
  letterPreview,
  letterStamp,
  threadsForFolder,
  threadHasHiddenLetters,
  visibleThreadLetters,
} from "@/lib/mail-chronology"
import { letterDisplayName, letterHoverPreview, realLetterAddress } from "@/lib/mail-sender"
import {
  forwardHref,
  printenForwardHref,
  printenReplyHref,
  replyAddress,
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

export function MailAttachments({
  user,
  folder,
  uid,
  office,
  initial,
  pending,
  open,
}: {
  user?: MailboxUser
  folder: MailList
  uid: string
  office: boolean
  initial: Array<{ index: number; filename: string; contentType: string; size: number }>
  pending: boolean
  open: boolean
}) {
  const [files, setFiles] = useState(initial)
  const [note, setNote] = useState("")
  const [preview, setPreview] = useState<{ filename: string; contentType: string; href: string } | null>(null)
  useEffect(() => {
    if (!user || (!open && !pending) || initial.length > 0) return
    void loadLetterAttachments({ box: user, folder, uid }).then((result) => {
      if (result.ok) setFiles(result.attachments)
    })
  }, [user, folder, uid, open, pending, initial.length])
  if (!user || (files.length === 0 && !pending)) return null
  return (
    <div className="mt-2 flex flex-col gap-2 text-sm">
      {files.length === 0 ? <p className="text-muted-foreground">В письме есть файл. Откройте письмо, чтобы увидеть вложение.</p> : null}
      {files.map((file) => (
        <div key={`${file.index}-${file.filename}`} className="flex flex-wrap items-center gap-3">
          <span>{file.filename}</span>
          <button
            type="button"
            className="underline"
            onClick={() =>
              setPreview({
                filename: file.filename,
                contentType: file.contentType,
                href: `/mail/attachment?box=${encodeURIComponent(user)}&folder=${encodeURIComponent(folder)}&uid=${encodeURIComponent(uid)}&n=${file.index}&view=1`,
              })
            }
          >
            Просмотр
          </button>
          <a
            href={`/mail/attachment?box=${encodeURIComponent(user)}&folder=${encodeURIComponent(folder)}&uid=${encodeURIComponent(uid)}&n=${file.index}`}
            className="underline"
          >
            Скачать
          </a>
          {office ? (
            <>
              <button
                type="button"
                className="underline"
                onClick={() => {
                  setNote("")
                  void saveMailAttachmentToFinance({ box: user, folder, uid, index: file.index, destination: "receipt" }).then((result) => {
                    setNote(result.ok ? result.note : result.error)
                  })
                }}
              >
                В Чеки
              </button>
              <button
                type="button"
                className="underline"
                onClick={() => {
                  setNote("")
                  void saveMailAttachmentToFinance({ box: user, folder, uid, index: file.index, destination: "auszug" }).then((result) => {
                    setNote(result.ok ? result.note : result.error)
                  })
                }}
              >
                В Auszug
              </button>
            </>
          ) : null}
        </div>
      ))}
      {note ? <p>{note}</p> : null}
      {preview ? <AttachmentPreview preview={preview} onClose={() => setPreview(null)} /> : null}
    </div>
  )
}

function AttachmentPreview({
  preview,
  onClose,
}: {
  preview: { filename: string; contentType: string; href: string }
  onClose: () => void
}) {
  const image = preview.contentType.startsWith("image/")
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-label={preview.filename}>
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col gap-3 rounded-xl bg-background p-4 shadow-lg">
        <div className="flex items-center justify-between gap-3">
          <p className="truncate text-sm font-medium">{preview.filename}</p>
          <button type="button" className="underline" onClick={onClose}>
            Закрыть
          </button>
        </div>
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview.href} alt={preview.filename} className="max-h-[75vh] w-full object-contain" />
        ) : (
          <iframe title={preview.filename} src={preview.href} className="h-[75vh] w-full rounded-md border" />
        )}
      </div>
    </div>
  )
}

export function MailPane({
  letters,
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
  const [openKey, setOpenKey] = useState(initialUid ? `${list}:${initialUid}` : null)
  const [openThreads, setOpenThreads] = useState<string[]>([])
  const [hoverKey, setHoverKey] = useState<string | null>(null)
  const [readIds, setReadIds] = useState<string[]>([])
  const [stars, setStars] = useState<Record<string, boolean>>({})
  const [translation, setTranslation] = useState<{ key: string; subject: string; body: string } | null>(null)
  const [showTranslation, setShowTranslation] = useState(false)
  const [translating, setTranslating] = useState(false)
  const [translateError, setTranslateError] = useState("")
  const [loaded, setLoaded] = useState<Record<string, { body: string; attachments: Array<{ index: number; filename: string; contentType: string; size: number }> }>>({})
  const [loadingKey, setLoadingKey] = useState<string | null>(null)
  const letter = letters.find((item) => letterKey(item) === openKey) ?? null
  async function ensureOpenedBody(row: ListedLetter) {
    const key = letterKey(row)
    if (!user || row.body || loaded[key]) return
    setLoadingKey(key)
    const result = await openLetterBody({ box: user, folder: letterFolder(row), uid: row.uid })
    setLoadingKey((current) => (current === key ? null : current))
    if (!result.ok) return
    setLoaded((current) => ({ ...current, [key]: { body: result.body, attachments: result.attachments } }))
  }
  function revealThread(threadKey: string) {
    setOpenThreads((keys) => (keys.includes(threadKey) ? keys : [...keys, threadKey]))
  }
  function hideThread(threadKey: string) {
    setOpenThreads((keys) => keys.filter((key) => key !== threadKey))
    const thread = threadsForFolder(groupConversation(letters), list).find((item) => item.key === threadKey)
    const newest = thread?.letters[0]
    setOpenKey((current) => {
      if (!current || !thread) return current
      if (newest && letterKey(newest) === current) return current
      return thread.letters.some((row) => letterKey(row) === current) ? null : current
    })
  }
  function openLetter(row: ListedLetter, threadKey?: string) {
    const key = letterKey(row)
    if (threadKey) revealThread(threadKey)
    setOpenKey(key)
    void ensureOpenedBody(row)
    if (!row.unread || !user) return
    setReadIds((ids) => (ids.includes(key) ? ids : [...ids, key]))
    const data = new FormData()
    data.set("box", user)
    data.set("folder", letterFolder(row))
    data.set("uid", row.uid)
    void markSeen(data)
  }
  const panelRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    setShowTranslation(false)
    setTranslateError("")
    setTranslating(false)
  }, [openKey])
  useEffect(() => {
    if (!letter) return
    void ensureOpenedBody(letter)
  }, [letter, openKey, user])
  useEffect(() => {
    if (!openKey || window.matchMedia("(min-width: 768px)").matches) return
    panelRef.current?.scrollIntoView({ block: "start", behavior: "smooth" })
  }, [openKey])
  const russian = translation?.key === (letter ? letterKey(letter) : null) ? translation : null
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
    const result = await translateLetter({
      subject: letter.subject,
      body: loaded[letterKey(letter)]?.body || letter.body,
    })
    setTranslating(false)
    if (!result.ok) {
      setTranslateError(result.error)
      return
    }
    setTranslation({ key: letterKey(letter), subject: result.subject, body: result.body })
    setShowTranslation(true)
  }
  const threads = threadsForFolder(groupConversation(letters), list)
  useEffect(() => {
    if (!initialUid) return
    const key = `${list}:${initialUid}`
    const thread = threads.find((item) => item.letters.some((row) => letterKey(row) === key))
    if (thread) revealThread(thread.key)
  }, [initialUid, list, letters])
  return (
    <div ref={panelRef} className="flex flex-col gap-4">
      {children}
      <div className="min-w-0 rounded-lg border px-3 py-4 md:px-5">
        {threads.length === 0 ? (
          <p className="px-1 py-2 text-sm text-muted-foreground">{empty}</p>
        ) : (
          <div className="flex flex-col gap-4">
            {threads.map((thread, index) => {
              const expanded = openThreads.includes(thread.key)
              const shownLetters = visibleThreadLetters(thread.letters, expanded)
              const hidden = threadHasHiddenLetters(thread.letters, expanded)
              return (
              <section
                key={thread.key}
                data-mail-thread={thread.key}
                data-mail-thread-open={expanded ? "1" : "0"}
                className={`flex flex-col gap-4 rounded-md border-l-4 px-3 py-3 ${threadAccent(index)}`}
              >
                <h2 className="text-sm font-medium">
                  {thread.label}
                  {(() => {
                    const head = thread.letters.find((item) => letterFolder(item) === "inbox") ?? thread.letters[0]
                    const address = head
                      ? realLetterAddress(
                          letterFolder(head) === "sent" ? { from: head.to, returnPath: "", sender: "" } : head,
                        )
                      : ""
                    return address && !thread.label.includes(address) ? ` · ${address}` : ""
                  })()}
                  {hidden ? (
                    <span className="ml-2 text-xs font-normal text-muted-foreground">
                      {thread.letters.length} в цепочке
                    </span>
                  ) : null}
                </h2>
                {groupLettersByDay(shownLetters).map((group) => (
                  <div key={group.key} className="flex flex-col gap-3">
                    <h3 className="text-xs text-muted-foreground">{group.label}</h3>
                    <ol className="relative flex flex-col gap-4 border-l border-neutral-300 pl-5">
                  {group.letters.map((row) => {
                    const stamp = letterStamp(row.at, row.date)
                    const key = letterKey(row)
                    const folder = letterFolder(row)
                    const unread = row.unread && !readIds.includes(key)
                    const starred = key in stars ? stars[key] : row.starred
                    const open = key === openKey
                    const text = row.body || loaded[key]?.body || ""
                    const long = letterNeedsExpand(text)
                    const shown = open && showTranslation && translation?.key === key ? translation.body : text
                    const body =
                      open && !text && loadingKey === key
                        ? "Письмо загружается…"
                        : !text
                          ? open
                            ? "В письме нет текста."
                            : ""
                          : !long || open
                            ? shown || "В письме нет текста."
                            : letterPreview(text)
                    const party = folder === "sent" ? { ...row, from: row.to, returnPath: "", sender: "" } : row
                    const who = letterDisplayName(party.from) || row.from || "—"
                    const realAddress = realLetterAddress(party)
                    const hoverPreview = letterHoverPreview({ ...party, body: text })
                    const replyLink =
                      user && home === "printen"
                        ? printenReplyHref(row.uid, folder)
                        : user
                          ? replyHref(user, row.uid, folder)
                          : ""
                    const forwardLink =
                      user && home === "printen"
                        ? printenForwardHref(row.uid, folder)
                        : user
                          ? forwardHref(user, row.uid, folder)
                          : ""
                    return (
                      <li
                        key={key}
                        className="relative"
                        onMouseEnter={() => setHoverKey(key)}
                        onMouseLeave={() => setHoverKey((current) => (current === key ? null : current))}
                      >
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
                              openLetter(row, thread.key)
                            }}
                            onKeyDown={(event) => {
                              if (event.key !== "Enter" && event.key !== " ") return
                              event.preventDefault()
                              openLetter(row, thread.key)
                            }}
                            aria-expanded={long ? open : undefined}
                            className="min-w-0 flex-1 cursor-pointer text-left text-sm select-text"
                          >
                            <span className={`block break-words select-text ${unread ? "font-semibold" : "font-medium"}`}>
                              {folder === "sent" ? "Ответ · " : ""}
                              {who}
                            </span>
                            {realAddress ? (
                              <span className="mt-0.5 block break-words select-text text-xs text-muted-foreground">
                                Настоящий адрес: {realAddress}
                              </span>
                            ) : null}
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
                                setStars((current) => ({ ...current, [key]: next }))
                                if (!user) return
                                const data = new FormData()
                                data.set("box", user)
                                data.set("folder", folder)
                                data.set("uid", row.uid)
                                data.set("starred", next ? "1" : "0")
                                void markStarred(data).then((ok) => {
                                  if (!ok) setStars((current) => ({ ...current, [key]: !next }))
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
                        {office && user ? (
                          <div className="relative z-10 mt-2 flex flex-wrap items-center gap-2">
                            <a
                              href={replyLink}
                              className="inline-flex h-8 items-center rounded-lg bg-primary px-2.5 text-sm font-medium text-primary-foreground"
                            >
                              Ответить
                            </a>
                            <a
                              href={forwardLink}
                              className="inline-flex h-8 items-center rounded-lg border px-2.5 text-sm"
                            >
                              Переслать
                            </a>
                            {folder === "inbox" ? (
                              <GelesenButton
                                user={user}
                                uid={row.uid}
                                list={folder}
                                to={replyAddress(row.from)}
                                subject={row.subject}
                                back={back}
                              />
                            ) : null}
                          </div>
                        ) : null}
                        <pre className="mt-2 font-sans text-sm break-words whitespace-pre-wrap select-text text-muted-foreground">
                          {body}
                        </pre>
                        {office && user ? (
                          <div className="relative z-10 mt-2 flex flex-wrap items-center gap-2">
                            {folder === "inbox" ? (
                              <SpamButton user={user} uid={row.uid} list={folder} back={back} />
                            ) : null}
                            <DeleteButton user={user} uid={row.uid} list={folder} back={back} />
                          </div>
                        ) : null}
                        <MailAttachments
                          user={user}
                          folder={folder}
                          uid={row.uid}
                          office={office}
                          initial={loaded[key]?.attachments ?? row.attachments ?? []}
                          pending={Boolean(row.attachmentsPending) && !(loaded[key]?.attachments?.length)}
                          open={open}
                        />
                        {long ? (
                          <button
                            type="button"
                            onClick={() => (open ? setOpenKey(null) : openLetter(row, thread.key))}
                            className="mt-2 text-sm underline"
                          >
                            {open ? "Свернуть" : "Раскрыть"}
                          </button>
                        ) : null}
                        {hoverKey === key && !open ? (
                          <button
                            type="button"
                            role="tooltip"
                            className="mt-2 max-w-xl cursor-pointer rounded-md border bg-background px-3 py-2 text-left text-sm shadow-md"
                            onClick={() => {
                              if (window.getSelection()?.toString()) return
                              openLetter(row, thread.key)
                            }}
                          >
                            <pre className="font-sans break-words whitespace-pre-wrap text-muted-foreground">
                              {hoverPreview}
                            </pre>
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
                              {showTranslation && translation?.key === key
                                ? "Оригинал"
                                : translating
                                  ? "Переводим…"
                                  : "Перевести"}
                            </button>
                            {!long ? (
                              <button type="button" onClick={() => setOpenKey(null)} className="text-sm underline">
                                Закрыть
                              </button>
                            ) : null}
                          </div>
                        ) : null}
                        {open && translateError ? (
                          <p className="mt-2 text-sm text-destructive">{translateError}</p>
                        ) : null}
                        {open && showTranslation && translation?.key === key ? (
                          <p className="mt-1 text-xs text-muted-foreground">Перевод на русский</p>
                        ) : null}
                      </li>
                    )
                  })}
                    </ol>
                  </div>
                ))}
                {expanded && thread.letters.length > 1 ? (
                  <button
                    type="button"
                    className="text-sm underline"
                    onClick={() => hideThread(thread.key)}
                  >
                    Скрыть цепочку
                  </button>
                ) : null}
              </section>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
