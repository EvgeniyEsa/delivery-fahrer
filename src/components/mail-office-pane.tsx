"use client"

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react"

import { markSeen, openLetterBody, translateLetter } from "@/app/(dashboard)/mail/actions"
import { DeleteButton, GelesenButton, SpamButton } from "@/app/(dashboard)/mail/spam-button"
import { MailAttachments } from "@/components/mail-pane"
import {
  filterLettersBySearch,
  groupConversation,
  letterClock,
  letterFolder,
  letterKey,
  letterStamp,
  senderLetterCount,
  threadsForFolder,
  visibleThreadLetters,
} from "@/lib/mail-chronology"
import {
  readMailScroll,
  shouldRememberMailScroll,
  writeMailScroll,
  type MailScrollPlace,
} from "@/lib/mail-open-scroll"
import { letterDisplayName } from "@/lib/mail-sender"
import {
  forwardHref,
  replyAddress,
  replyHref,
  type ListedLetter,
  type MailboxUser,
  type MailList,
} from "@/lib/mailbox"

function mailOverlay() {
  const overlay = document.querySelector("[data-mail-overlay]")
  return overlay instanceof HTMLElement ? overlay : null
}

function currentMailScroll(list: HTMLElement | null) {
  return readMailScroll(mailOverlay(), list, window.scrollY)
}

function applyMailScroll(place: MailScrollPlace, list: HTMLElement | null) {
  writeMailScroll(place, mailOverlay(), list, (top) => window.scrollTo(0, top))
}

function OfficeLetterPreview({
  letter,
  previewKey,
  previewText,
  user,
  loaded,
  translating,
  showTranslation,
  translationKey,
  translateError,
  onTranslate,
}: {
  letter: ListedLetter
  previewKey: string
  previewText: string
  user: MailboxUser
  loaded: Record<string, { body: string; attachments: Array<{ index: number; filename: string; contentType: string; size: number }> }>
  translating: boolean
  showTranslation: boolean
  translationKey: string | null
  translateError: string
  onTranslate: () => void
}) {
  return (
    <div className="flex flex-col gap-3">
      <div>
        <h2 className="text-base font-semibold">{letter.subject || "без темы"}</h2>
        <p className="text-sm text-muted-foreground">
          {letterFolder(letter) === "sent" ? letter.to : letter.from}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <a href={replyHref(user, letter.uid, letterFolder(letter))} className="inline-flex h-8 items-center rounded-lg bg-primary px-2.5 text-sm font-medium text-primary-foreground">
          Ответить
        </a>
        <a href={forwardHref(user, letter.uid, letterFolder(letter))} className="inline-flex h-8 items-center rounded-lg border px-2.5 text-sm">
          Переслать
        </a>
        {letterFolder(letter) === "inbox" ? (
          <GelesenButton user={user} uid={letter.uid} list={letterFolder(letter)} to={replyAddress(letter.from)} subject={letter.subject} />
        ) : null}
        {letterFolder(letter) === "inbox" ? <SpamButton user={user} uid={letter.uid} list="inbox" /> : null}
        <DeleteButton user={user} uid={letter.uid} list={letterFolder(letter)} />
      </div>
      <pre className="font-sans text-sm break-words whitespace-pre-wrap select-text">{previewText}</pre>
      <MailAttachments
        user={user}
        folder={letterFolder(letter)}
        uid={letter.uid}
        office
        initial={loaded[previewKey]?.attachments ?? letter.attachments ?? []}
        pending={Boolean(letter.attachmentsPending) && !(loaded[previewKey]?.attachments?.length)}
        open
      />
      <button type="button" disabled={translating} onClick={onTranslate} className="self-start text-sm underline disabled:opacity-60">
        {showTranslation && translationKey === previewKey ? "Оригинал" : translating ? "Переводим…" : "Перевести"}
      </button>
      {translateError ? <p className="text-sm text-destructive">{translateError}</p> : null}
    </div>
  )
}

export function MailOfficePane({
  letters,
  empty,
  initialUid = null,
  user,
  list = "inbox",
  children,
}: {
  letters: ListedLetter[]
  empty: string
  initialUid?: string | null
  user: MailboxUser
  list?: MailList
  children?: ReactNode
}) {
  const [query, setQuery] = useState("")
  const [openKey, setOpenKey] = useState(initialUid ? `${list}:${initialUid}` : null)
  const [openThreads, setOpenThreads] = useState<string[]>([])
  const [readIds, setReadIds] = useState<string[]>([])
  const [loaded, setLoaded] = useState<Record<string, { body: string; attachments: Array<{ index: number; filename: string; contentType: string; size: number }> }>>({})
  const [loadingKey, setLoadingKey] = useState<string | null>(null)
  const [translation, setTranslation] = useState<{ key: string; body: string } | null>(null)
  const [showTranslation, setShowTranslation] = useState(false)
  const [translating, setTranslating] = useState(false)
  const [translateError, setTranslateError] = useState("")
  const listRef = useRef<HTMLDivElement>(null)
  const savedScroll = useRef<MailScrollPlace | null>(null)
  const restoreAfterClose = useRef(false)

  const visibleLetters = filterLettersBySearch(letters, query)
  const threads = threadsForFolder(groupConversation(visibleLetters), list)
  const letter = letters.find((item) => letterKey(item) === openKey) ?? null

  async function ensureOpenedBody(row: ListedLetter) {
    const key = letterKey(row)
    if (row.body || loaded[key]) return
    setLoadingKey(key)
    const result = await openLetterBody({ box: user, folder: letterFolder(row), uid: row.uid })
    setLoadingKey((current) => (current === key ? null : current))
    if (!result.ok) return
    setLoaded((current) => ({ ...current, [key]: { body: result.body, attachments: result.attachments } }))
  }

  function rememberScrollPlace() {
    if (!shouldRememberMailScroll(openKey) && savedScroll.current) return
    savedScroll.current = currentMailScroll(listRef.current)
  }

  function revealThread(key: string) {
    setOpenThreads((keys) => (keys.includes(key) ? keys : [...keys, key]))
  }

  function hideThread(key: string) {
    setOpenThreads((keys) => keys.filter((item) => item !== key))
  }

  function openLetter(row: ListedLetter) {
    const key = letterKey(row)
    rememberScrollPlace()
    setOpenKey(key)
    void ensureOpenedBody(row)
    if (!row.unread || readIds.includes(key)) return
    setReadIds((ids) => (ids.includes(key) ? ids : [...ids, key]))
    const data = new FormData()
    data.set("box", user)
    data.set("folder", letterFolder(row))
    data.set("uid", row.uid)
    void markSeen(data)
  }

  function closeLetter() {
    restoreAfterClose.current = true
    setOpenKey(null)
  }

  useEffect(() => {
    if (!initialUid) return
    const key = `${list}:${initialUid}`
    const row = letters.find((item) => letterKey(item) === key)
    if (row) openLetter(row)
  }, [initialUid, list])

  useEffect(() => {
    setShowTranslation(false)
    setTranslateError("")
    setTranslating(false)
  }, [openKey])

  useLayoutEffect(() => {
    if (openKey && !savedScroll.current) {
      savedScroll.current = currentMailScroll(listRef.current)
    }
    if (openKey || !restoreAfterClose.current) return
    restoreAfterClose.current = false
    const place = savedScroll.current
    savedScroll.current = null
    if (!place) return
    applyMailScroll(place, listRef.current)
  }, [openKey])

  async function translateOpen() {
    if (!letter) return
    const key = letterKey(letter)
    if (showTranslation && translation?.key === key) {
      setShowTranslation(false)
      return
    }
    if (translation?.key === key) {
      setShowTranslation(true)
      return
    }
    setTranslating(true)
    setTranslateError("")
    const result = await translateLetter({
      subject: letter.subject,
      body: loaded[key]?.body || letter.body,
    })
    setTranslating(false)
    if (!result.ok) {
      setTranslateError(result.error)
      return
    }
    setTranslation({ key, body: result.body })
    setShowTranslation(true)
  }

  const previewKey = letter ? letterKey(letter) : null
  const previewBody = letter ? loaded[previewKey ?? ""]?.body || letter.body : ""
  const previewText =
    letter && showTranslation && translation?.key === previewKey
      ? translation.body
      : previewBody || (loadingKey === previewKey ? "Письмо загружается…" : "Выберите письмо слева.")

  const preview = letter && previewKey ? (
    <OfficeLetterPreview
      letter={letter}
      previewKey={previewKey}
      previewText={previewText}
      user={user}
      loaded={loaded}
      translating={translating}
      showTranslation={showTranslation}
      translationKey={translation?.key ?? null}
      translateError={translateError}
      onTranslate={() => void translateOpen()}
    />
  ) : null

  return (
    <div className="grid min-h-[32rem] gap-3 lg:grid-cols-[minmax(16rem,22rem)_minmax(0,1fr)]">
      <a
        href="/dashboard"
        data-mail-close=""
        aria-label="Закрыть почту"
        className="inline-flex h-8 w-fit items-center rounded-lg border px-2.5 text-sm lg:col-span-2"
      >
        ← Закрыть почту
      </a>
      {children}
      <section data-mail-list="" className="min-w-0 rounded-lg border">
        <div className="border-b p-3">
          <label className="sr-only" htmlFor="mail-office-search">
            Поиск по отправителю и теме
          </label>
          <input
            id="mail-office-search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Отправитель или тема"
            className="h-9 w-full rounded-md border px-3 text-sm"
          />
        </div>
        {threads.length === 0 ? (
          <p className="px-3 py-4 text-sm text-muted-foreground">{query.trim() ? "Ничего не найдено." : empty}</p>
        ) : (
          <div ref={listRef} className="flex flex-col lg:max-h-[70vh] lg:overflow-y-auto">
            {threads.map((thread) => {
              const expanded = openThreads.includes(thread.key)
              const shown = visibleThreadLetters(thread.letters, expanded)
              return (
                <section key={thread.key} data-mail-thread={thread.key} data-mail-thread-open={expanded ? "1" : "0"} className="border-b">
                  <button
                    type="button"
                    className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm font-medium"
                    onClick={() => (expanded ? hideThread(thread.key) : revealThread(thread.key))}
                  >
                    <span className="min-w-0 truncate">{thread.label}</span>
                    <span data-mail-sender-count="" className="shrink-0 rounded-full bg-muted px-1.5 text-xs">
                      {senderLetterCount(thread.letters)}
                    </span>
                  </button>
                  {shown.map((row) => {
                    const key = letterKey(row)
                    const unread = row.unread && !readIds.includes(key)
                    const folder = letterFolder(row)
                    const who = letterDisplayName(folder === "sent" ? row.to : row.from) || row.from || "—"
                    return (
                      <div key={key}>
                        <button
                          type="button"
                          onClick={() => openLetter(row)}
                          className={`flex w-full flex-col gap-0.5 px-3 py-2 text-left text-sm ${key === openKey ? "bg-muted" : ""}`}
                        >
                          <span className={`truncate ${unread ? "font-semibold" : ""}`}>
                            {folder === "sent" ? "Ответ · " : ""}
                            {who}
                          </span>
                          <span className="truncate text-muted-foreground">{row.subject || "без темы"}</span>
                          <span className="text-xs text-muted-foreground">{letterClock(letterStamp(row.at, row.date))}</span>
                        </button>
                        {key === openKey && preview ? (
                          <div data-mail-preview-inline="" className="border-t bg-muted/30 px-3 py-3 lg:hidden">
                            {preview}
                            <button
                              type="button"
                              data-mail-letter-close=""
                              onClick={closeLetter}
                              className="mt-3 text-sm underline"
                            >
                              Закрыть
                            </button>
                          </div>
                        ) : null}
                      </div>
                    )
                  })}
                </section>
              )
            })}
          </div>
        )}
      </section>
      <section data-mail-preview="" className="hidden min-w-0 rounded-lg border p-4 lg:block">
        {preview ?? <p className="text-sm text-muted-foreground">Выберите письмо слева.</p>}
      </section>
    </div>
  )
}
