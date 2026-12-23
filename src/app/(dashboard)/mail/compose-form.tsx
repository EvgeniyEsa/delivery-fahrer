"use client"

import { useActionState, useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { Paperclip } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { dictateInto } from "@/lib/mail-dictate"
import { dictationLabel, grokLanguage, preferredAudioMime, recordedClip } from "@/lib/mail-grok"
import { mailAddressHintsFor, type MailAddressHint } from "@/lib/mail-address-hints"
import { mailBodyBoxHeight } from "@/lib/mail-compose-size"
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
  hints = [],
}: {
  user: MailboxUser
  to?: string
  subject?: string
  body?: string
  incoming?: string
  lockFrom?: boolean
  back?: string
  hints?: MailAddressHint[]
}) {
  const [state, action, pending] = useActionState(sendMailboxLetter, null as MailSendState)
  const [text, setText] = useState(body)
  const [lang, setLang] = useState("de-DE")
  const [listening, setListening] = useState(false)
  const [sending, setSending] = useState(false)
  const [hint, setHint] = useState("")
  const [tone, setTone] = useState("")
  const [drafting, setDrafting] = useState(false)
  const [files, setFiles] = useState<File[]>([])
  const [preview, setPreview] = useState<{ name: string; type: string; href: string } | null>(null)
  const router = useRouter()
  const refreshed = useRef<MailSendState>(null)
  const area = useRef<HTMLTextAreaElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const recorder = useRef<MediaRecorder | null>(null)
  const stream = useRef<MediaStream | null>(null)
  const chunks = useRef<Blob[]>([])
  const discard = useRef(false)
  const origin = useRef({ text: body, cursor: body.length })
  const place = useRef<number | null>(null)
  useEffect(() => {
    if (state?.ok && refreshed.current !== state) {
      refreshed.current = state
      setFiles([])
      if (fileInput.current) fileInput.current.value = ""
      router.refresh()
    }
  }, [state, router])
  useEffect(() => {
    const node = area.current
    const cursor = place.current
    if (!node) return
    fitMailBody(node)
    if (cursor == null) return
    node.selectionStart = cursor
    node.selectionEnd = cursor
    place.current = null
  }, [text])
  useEffect(() => {
    const fit = () => fitMailBody(area.current)
    fit()
    window.addEventListener("resize", fit)
    return () => window.removeEventListener("resize", fit)
  }, [])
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
  function keepAttachments(next: File[]) {
    setFiles(next)
    const transfer = new DataTransfer()
    for (const file of next) transfer.items.add(file)
    if (fileInput.current) fileInput.current.files = transfer.files
  }
  function removeAttachment(index: number) {
    keepAttachments(files.filter((_, item) => item !== index))
  }
  function openAttachment(file: File) {
    if (preview) URL.revokeObjectURL(preview.href)
    setPreview({ name: file.name, type: file.type, href: URL.createObjectURL(file) })
  }
  function closeAttachment() {
    if (preview) URL.revokeObjectURL(preview.href)
    setPreview(null)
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
      <div className="grid gap-3 md:grid-cols-2">
        <div className="flex flex-col gap-1">
          <Label htmlFor="mail-to">Кому</Label>
          <MailAddressField id="mail-to" name="to" defaultValue={to} hints={hints} required />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="mail-cc">Копия</Label>
          <MailAddressField id="mail-cc" name="cc" hints={hints} multiple />
        </div>
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="mail-subject">Тема</Label>
        <Input id="mail-subject" name="subject" required defaultValue={subject} />
      </div>
      <div className="flex flex-col gap-2">
        <input
          ref={fileInput}
          id="mail-attachment"
          name="attachment"
          type="file"
          multiple
          accept="application/pdf,.pdf,image/jpeg,.jpg,.jpeg,image/png,.png,text/csv,.csv,text/plain,.txt"
          onChange={(event) => keepAttachments([...(event.target.files ?? [])])}
          className="sr-only"
        />
        <Button
          type="button"
          variant="outline"
          data-mail-attach=""
          onClick={() => fileInput.current?.click()}
        >
          <Paperclip />
          Прикрепить
        </Button>
        {files.length > 0 ? (
          <ul className="flex flex-col gap-1 text-sm">
            {files.map((file, index) => (
              <li key={`${file.name}-${file.size}-${index}`} className="flex flex-wrap items-center gap-3">
                <span>{file.name}</span>
                <button type="button" className="underline" onClick={() => openAttachment(file)}>
                  Просмотр
                </button>
                <button type="button" className="underline" onClick={() => removeAttachment(index)}>
                  Удалить
                </button>
              </li>
            ))}
          </ul>
        ) : null}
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
          rows={18}
          value={text}
          onChange={(event) => setText(event.target.value)}
          className="min-h-[32rem] w-full resize-none overflow-hidden select-text rounded-lg border bg-transparent px-2.5 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        />
        {hint ? <p className="text-sm text-destructive">{hint}</p> : null}
      </div>
      {preview ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-label={preview.name}>
          <div className="flex max-h-[90vh] w-full max-w-4xl flex-col gap-3 rounded-xl bg-background p-4 shadow-lg">
            <div className="flex items-center justify-between gap-3">
              <p className="truncate text-sm font-medium">{preview.name}</p>
              <button type="button" className="underline" onClick={closeAttachment}>
                Закрыть
              </button>
            </div>
            {preview.type.startsWith("image/") ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={preview.href} alt={preview.name} className="max-h-[75vh] w-full object-contain" />
            ) : (
              <iframe title={preview.name} src={preview.href} className="h-[75vh] w-full rounded-md border" />
            )}
          </div>
        </div>
      ) : null}
      {state?.ok === false ? <p className="text-sm text-destructive">{state.error}</p> : null}
      {state?.ok === true ? <p className="text-sm">Письмо ушло.</p> : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          data-mail-attach=""
          onClick={() => fileInput.current?.click()}
        >
          <Paperclip />
          Прикрепить
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Отправляем…" : "Отправить"}
        </Button>
      </div>
    </form>
  )
}

function MailAddressField({
  id,
  name,
  defaultValue = "",
  hints,
  required = false,
  multiple = false,
}: {
  id: string
  name: string
  defaultValue?: string
  hints: MailAddressHint[]
  required?: boolean
  multiple?: boolean
}) {
  const [value, setValue] = useState(defaultValue)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const matches = mailAddressHintsFor(hints, multiple ? lastAddressPart(value) : value)
  const visible = open && matches.length > 0

  function pick(email: string) {
    setValue(multiple ? replaceLastAddressPart(value, email) : email)
    setOpen(false)
    setActive(-1)
  }

  return (
    <div className="relative">
      <Input
        id={id}
        name={name}
        type={multiple ? "text" : "email"}
        autoComplete="off"
        required={required}
        value={value}
        aria-autocomplete="list"
        aria-expanded={visible}
        onChange={(event) => {
          setValue(event.target.value)
          setOpen(true)
          setActive(-1)
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(event) => {
          if (!visible) return
          if (event.key === "ArrowDown") {
            event.preventDefault()
            setActive((current) => (current + 1) % matches.length)
          } else if (event.key === "ArrowUp") {
            event.preventDefault()
            setActive((current) => (current <= 0 ? matches.length - 1 : current - 1))
          } else if (event.key === "Enter" && active >= 0) {
            event.preventDefault()
            pick(matches[active]?.email ?? value)
          } else if (event.key === "Escape") {
            setOpen(false)
            setActive(-1)
          }
        }}
      />
      {visible ? (
        <ul className="absolute z-20 mt-1 max-h-60 w-full overflow-auto rounded-lg border bg-popover py-1 text-sm shadow-md">
          {matches.map((hint, index) => (
            <li key={hint.email}>
              <button
                type="button"
                className={`block w-full px-3 py-2 text-left ${index === active ? "bg-accent" : ""}`}
                onMouseDown={(event) => {
                  event.preventDefault()
                  pick(hint.email)
                }}
              >
                <span className="block">{hint.name || hint.email}</span>
                {hint.name && hint.name !== hint.email ? (
                  <span className="block text-muted-foreground">{hint.email}</span>
                ) : null}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}

function lastAddressPart(value: string) {
  const parts = value.split(",")
  return (parts.at(-1) ?? "").trim()
}

function replaceLastAddressPart(value: string, email: string) {
  const parts = value.split(",")
  parts[parts.length - 1] = ` ${email}`
  return parts.join(",").replace(/^ /, "")
}

function fitMailBody(node: HTMLTextAreaElement | null) {
  if (!node) return
  node.style.height = "auto"
  const floor = Number.parseFloat(getComputedStyle(node).minHeight) || 0
  node.style.height = `${mailBodyBoxHeight(node.scrollHeight, floor)}px`
}
