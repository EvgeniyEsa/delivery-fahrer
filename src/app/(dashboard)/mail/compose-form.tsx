"use client"

import { useActionState, useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { dictateHint, dictateInto } from "@/lib/mail-dictate"
import { MAILBOX_USERS, mailboxAddress, type MailboxUser } from "@/lib/mailbox"

import { sendMailboxLetter, type MailSendState } from "./actions"

type Heard = {
  results: ArrayLike<{ isFinal: boolean; 0?: { transcript: string } } | undefined>
}

type Dictation = {
  lang: string
  continuous: boolean
  interimResults: boolean
  start: () => void
  stop: () => void
  abort: () => void
  onresult: ((event: Heard) => void) | null
  onerror: ((event: { error: string }) => void) | null
  onend: (() => void) | null
}

function openDictation(): Dictation | null {
  if (typeof window === "undefined") return null
  const host = window as Window & {
    SpeechRecognition?: new () => Dictation
    webkitSpeechRecognition?: new () => Dictation
  }
  const Ctor = host.SpeechRecognition ?? host.webkitSpeechRecognition
  if (!Ctor) return null
  const recognition = new Ctor()
  recognition.continuous = true
  recognition.interimResults = true
  return recognition
}

export function ComposeForm({
  user,
  to = "",
  subject = "",
  body = "",
  lockFrom = false,
  back,
}: {
  user: MailboxUser
  to?: string
  subject?: string
  body?: string
  lockFrom?: boolean
  back?: string
}) {
  const [state, action, pending] = useActionState(sendMailboxLetter, null as MailSendState)
  const [text, setText] = useState(body)
  const [lang, setLang] = useState("de-DE")
  const [listening, setListening] = useState(false)
  const [hint, setHint] = useState("")
  const router = useRouter()
  const refreshed = useRef<MailSendState>(null)
  const area = useRef<HTMLTextAreaElement>(null)
  const heard = useRef<Dictation | null>(null)
  const origin = useRef({ text: body, cursor: body.length })
  const place = useRef<number | null>(null)
  useEffect(() => {
    if (state?.ok && refreshed.current !== state) {
      refreshed.current = state
      router.refresh()
    }
  }, [state, router])
  useEffect(() => {
    const node = area.current
    const cursor = place.current
    if (!node || cursor == null) return
    node.selectionStart = cursor
    node.selectionEnd = cursor
    place.current = null
  }, [text])
  useEffect(() => () => heard.current?.abort(), [])
  function stopDictation() {
    heard.current?.stop()
    heard.current = null
    setListening(false)
  }
  function startDictation() {
    const recognition = openDictation()
    if (!recognition) {
      setHint("В этом браузере нет диктовки. Откройте письмо в Chrome.")
      return
    }
    const node = area.current
    origin.current = { text, cursor: node ? node.selectionStart : text.length }
    recognition.lang = lang
    recognition.onresult = (event) => {
      let said = ""
      for (let index = 0; index < event.results.length; index += 1) {
        said += `${event.results[index]?.[0]?.transcript ?? ""} `
      }
      const next = dictateInto(origin.current.text, said, origin.current.cursor)
      place.current = next.cursor
      setText(next.text)
    }
    recognition.onerror = (event) => {
      const message = dictateHint(event.error)
      if (message) setHint(message)
      setListening(false)
    }
    recognition.onend = () => {
      heard.current = null
      setListening(false)
    }
    setHint("")
    setListening(true)
    heard.current = recognition
    try {
      recognition.start()
    } catch {
      heard.current = null
      setListening(false)
      setHint("Диктовка остановилась.")
    }
  }
  return (
    <form action={action} className="flex flex-col gap-3 rounded-lg border p-4">
      {back ? <input type="hidden" name="back" value={back} /> : null}
      <div className="flex flex-col gap-1">
        <Label htmlFor="mail-from">От кого</Label>
        {lockFrom ? (
          <>
            <input type="hidden" name="from" value={user} />
            <p id="mail-from" className="text-sm">
              {mailboxAddress(user)}
            </p>
          </>
        ) : (
          <select
            id="mail-from"
            name="from"
            defaultValue={user}
            className="h-8 rounded-lg border bg-transparent px-2 text-sm"
          >
            {MAILBOX_USERS.map((name) => (
              <option key={name} value={name}>
                {mailboxAddress(name)}
              </option>
            ))}
          </select>
        )}
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        <div className="flex flex-col gap-1">
          <Label htmlFor="mail-to">Кому</Label>
          <Input id="mail-to" name="to" type="email" autoComplete="email" required defaultValue={to} />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="mail-cc">Копия</Label>
          <Input id="mail-cc" name="cc" type="text" autoComplete="off" placeholder="адрес, адрес" />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="mail-bcc">Скрытая копия</Label>
          <Input id="mail-bcc" name="bcc" type="text" autoComplete="off" placeholder="адрес, адрес" />
        </div>
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="mail-subject">Тема</Label>
        <Input id="mail-subject" name="subject" required defaultValue={subject} />
      </div>
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between gap-2">
          <Label htmlFor="mail-body">Текст</Label>
          <div className="flex items-center gap-2">
            <select
              aria-label="Язык диктовки"
              value={lang}
              disabled={listening}
              onChange={(event) => setLang(event.target.value)}
              className="h-7 rounded-md border bg-transparent px-2 text-xs"
            >
              <option value="de-DE">немецкий</option>
              <option value="ru-RU">русский</option>
            </select>
            <button
              type="button"
              aria-pressed={listening}
              onClick={() => (listening ? stopDictation() : startDictation())}
              className="text-sm underline"
            >
              {listening ? "Слушаю…" : "Голосом"}
            </button>
          </div>
        </div>
        <textarea
          ref={area}
          id="mail-body"
          name="body"
          required
          rows={8}
          value={text}
          onChange={(event) => {
            if (listening) stopDictation()
            setText(event.target.value)
          }}
          className="w-full rounded-lg border bg-transparent px-2.5 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        />
        {hint ? <p className="text-sm text-destructive">{hint}</p> : null}
      </div>
      {state?.ok === false ? <p className="text-sm text-destructive">{state.error}</p> : null}
      {state?.ok === true ? <p className="text-sm">Письмо ушло.</p> : null}
      <Button type="submit" disabled={pending}>
        {pending ? "Отправляем…" : "Отправить"}
      </Button>
    </form>
  )
}
