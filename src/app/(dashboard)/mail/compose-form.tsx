"use client"

import { useActionState, useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { dictateInto } from "@/lib/mail-dictate"
import { dictationLabel, grokLanguage, preferredAudioMime, recordedClip } from "@/lib/mail-grok"
import { MAILBOX_USERS, mailboxAddress, type MailboxUser } from "@/lib/mailbox"

import { replyWithDraft } from "@/lib/mail-draft"

import { draftReply, sendMailboxLetter, transcribeDictation, type MailSendState } from "./actions"

export function ComposeForm({
  user,
  to = "",
  subject = "",
  body = "",
  incoming = "",
  lockFrom = false,
  back,
}: {
  user: MailboxUser
  to?: string
  subject?: string
  body?: string
  incoming?: string
  lockFrom?: boolean
  back?: string
}) {
  const [state, action, pending] = useActionState(sendMailboxLetter, null as MailSendState)
  const [text, setText] = useState(body)
  const [lang, setLang] = useState("de-DE")
  const [listening, setListening] = useState(false)
  const [sending, setSending] = useState(false)
  const [hint, setHint] = useState("")
  const [tone, setTone] = useState("")
  const [drafting, setDrafting] = useState(false)
  const router = useRouter()
  const refreshed = useRef<MailSendState>(null)
  const area = useRef<HTMLTextAreaElement>(null)
  const recorder = useRef<MediaRecorder | null>(null)
  const stream = useRef<MediaStream | null>(null)
  const chunks = useRef<Blob[]>([])
  const discard = useRef(false)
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
  useEffect(
    () => () => {
      discard.current = true
      if (recorder.current && recorder.current.state !== "inactive") recorder.current.stop()
      stream.current?.getTracks().forEach((track) => track.stop())
    },
    [],
  )
  async function composeReply() {
    setDrafting(true)
    setHint("")
    const result = await draftReply({ letter: incoming, instruction: tone })
    setDrafting(false)
    if (!result.ok) {
      setHint(result.error)
      return
    }
    const next = replyWithDraft(result.text, body)
    place.current = result.text.length
    setText(next)
  }
  function releaseMic() {
    stream.current?.getTracks().forEach((track) => track.stop())
    stream.current = null
    recorder.current = null
  }
  async function sendRecording(blob: Blob) {
    releaseMic()
    setListening(false)
    if (discard.current) return
    const clip = recordedClip(blob.size, blob.type)
    if (!clip.ok) {
      setHint(clip.error)
      return
    }
    setSending(true)
    setHint("")
    const bodyData = new FormData()
    bodyData.set("audio", new File([blob], clip.name, { type: clip.mime }))
    bodyData.set("language", grokLanguage(lang))
    const result = await transcribeDictation(bodyData)
    if (discard.current) return
    setSending(false)
    if (!result.ok) {
      setHint(result.error)
      return
    }
    const next = dictateInto(origin.current.text, result.text, origin.current.cursor)
    place.current = next.cursor
    setText(next.text)
  }
  function stopDictation() {
    const rec = recorder.current
    if (rec && rec.state !== "inactive") rec.stop()
    else setListening(false)
  }
  async function startDictation() {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setHint("В этом браузере нет записи. Откройте письмо в Chrome.")
      return
    }
    try {
      const live = await navigator.mediaDevices.getUserMedia({ audio: true })
      stream.current = live
      const mime = preferredAudioMime((type) => MediaRecorder.isTypeSupported(type))
      const rec = new MediaRecorder(live, mime ? { mimeType: mime } : undefined)
      chunks.current = []
      rec.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.current.push(event.data)
      }
      rec.onstop = () => {
        const blob = new Blob(chunks.current, { type: rec.mimeType || mime || "audio/webm" })
        chunks.current = []
        void sendRecording(blob)
      }
      recorder.current = rec
      const node = area.current
      origin.current = { text, cursor: node ? node.selectionStart : text.length }
      rec.start()
      setHint("")
      setListening(true)
    } catch {
      releaseMic()
      setListening(false)
      setHint("Разрешите микрофон.")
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
          <Input id="mail-cc" name="cc" type="text" autoComplete="off" />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="mail-bcc">Скрытая копия</Label>
          <Input id="mail-bcc" name="bcc" type="text" autoComplete="off" />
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
              disabled={listening || sending}
              onChange={(event) => setLang(event.target.value)}
              className="h-7 rounded-md border bg-transparent px-2 text-xs"
            >
              <option value="de-DE">немецкий</option>
              <option value="ru-RU">русский</option>
            </select>
            <button
              type="button"
              aria-pressed={listening}
              disabled={sending}
              onClick={() => (listening ? stopDictation() : void startDictation())}
              className="text-sm underline disabled:opacity-60"
            >
              {dictationLabel(listening, sending)}
            </button>
          </div>
        </div>
        {incoming.trim() ? (
          <div className="flex flex-col gap-2 rounded-lg bg-muted/60 p-3">
            <Label htmlFor="mail-tone">Как ответить</Label>
            <Input
              id="mail-tone"
              value={tone}
              placeholder="например: вежливо подтверди и попроси новый счёт"
              onChange={(event) => setTone(event.target.value)}
            />
            <button
              type="button"
              disabled={drafting || pending}
              onClick={() => void composeReply()}
              className="h-10 rounded-lg bg-neutral-950 px-3 text-sm text-white disabled:opacity-50"
            >
              {drafting ? "Составляю…" : "Составить"}
            </button>
          </div>
        ) : null}
        <textarea
          ref={area}
          id="mail-body"
          name="body"
          required
          rows={8}
          value={text}
          onChange={(event) => setText(event.target.value)}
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
