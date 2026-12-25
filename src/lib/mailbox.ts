import { attachmentInfos, letterAttachments, type MailFile as OutgoingMailFile } from "./mail-attachments.ts"

export { letterAttachments }

export const MAILBOX_USERS = ["rechnungen", "info", "evgenii.esaulko", "tarasbulba", "bestellungen"] as const
export type MailboxUser = (typeof MAILBOX_USERS)[number]

export const MAILBOX = "rechnungen@broetli.com"
export const MAILDIR = "/home/rechnungen/Maildir"
export const SERVER_IP = "95.111.236.145"
export const STUCK_AFTER_MINUTES = 15
export const MAIL_REFRESH_MS = 30_000
export const SPAM_FOLDER = "Junk"
export const TRASH_FOLDER = "Trash"
export const SENT_FOLDER = "Sent"
export type MailList = "inbox" | "sent"

export function mailList(value: string | undefined): MailList {
  return value === "sent" ? "sent" : "inbox"
}

export function isMailboxUser(value: string): value is MailboxUser {
  return (MAILBOX_USERS as readonly string[]).includes(value)
}

export function selectedMailbox(value: string | undefined): MailboxUser {
  if (value === "evgeniy.isaulko") return "evgenii.esaulko"
  if (value && isMailboxUser(value)) return value
  return "rechnungen"
}

export function mailboxAddress(user: MailboxUser): string {
  return `${user}@broetli.com`
}

export function mailboxDir(user: MailboxUser): string {
  return `/home/${user}/Maildir`
}

export function mailboxTabHref(user: MailboxUser, list: MailList = "inbox"): string {
  const params = new URLSearchParams()
  if (user !== "rechnungen") params.set("box", user)
  if (list === "sent") params.set("folder", "sent")
  const query = params.toString()
  return query ? `/mail?${query}` : "/mail"
}

export function mailUid(value: string | undefined): string | null {
  const uid = (value ?? "").trim()
  return /^[1-9]\d{0,11}$/.test(uid) ? uid : null
}

export const PRINTEN_MAILBOX = "tarasbulba" as const satisfies MailboxUser

export function printenMailHref(uid?: string | null): string {
  return uid && mailUid(uid) ? `/printen/mail?letter=${uid}` : "/printen/mail"
}

export function printenMailQuery(list: MailList = "inbox", extra: Record<string, string> = {}): string {
  const params = new URLSearchParams()
  if (list === "sent") params.set("folder", "sent")
  for (const [key, value] of Object.entries(extra)) params.set(key, value)
  const query = params.toString()
  return query ? `/printen/mail?${query}` : "/printen/mail"
}

export function printenComposeHref(list: MailList = "inbox"): string {
  return printenMailQuery(list, { compose: "1" })
}

export function printenReplyHref(uid: string, list: MailList = "inbox"): string {
  return printenMailQuery(list, { letter: uid, compose: "1" })
}

export function printenForwardHref(uid: string, list: MailList = "inbox"): string {
  return printenMailQuery(list, { letter: uid, compose: "1", forward: "1" })
}

export function safeMailBack(value: string): string | null {
  if (value === "/printen/mail" || value === "/printen/mail?folder=sent") return value
  return null
}

export function mailboxActionAllowed(
  user: MailboxUser,
  actor: { office: boolean; printen: boolean },
): boolean {
  if (actor.office) return true
  return actor.printen && user === PRINTEN_MAILBOX
}

export function letterHref(user: MailboxUser, uid: string, list: MailList = "inbox"): string {
  const tab = mailboxTabHref(user, list)
  return `${tab}${tab.includes("?") ? "&" : "?"}letter=${uid}`
}

export function replyHref(user: MailboxUser, uid: string, list: MailList = "inbox"): string {
  return `${letterHref(user, uid, list)}&compose=1`
}

export function forwardHref(user: MailboxUser, uid: string, list: MailList = "inbox"): string {
  return `${letterHref(user, uid, list)}&compose=1&forward=1`
}

export function replyAddress(from: string): string {
  const angle = /<([^<>\s]+@[^<>\s]+)>/.exec(from)
  if (angle) return angle[1]
  const bare = from.trim()
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(bare) ? bare : ""
}

export function replySubject(subject: string): string {
  const clean = subject.trim()
  if (/^re:/i.test(clean)) return clean
  return clean ? `Re: ${clean}` : "Re:"
}

export function replyBody(text: string): string {
  const quoted = text
    .trim()
    .split("\n")
    .map((line) => `> ${line}`)
    .join("\n")
  return quoted ? `\n\n${quoted}` : ""
}

export function forwardSubject(subject: string): string {
  const clean = subject.trim()
  if (/^fwd:/i.test(clean)) return clean
  return clean ? `Fwd: ${clean}` : "Fwd:"
}

export function forwardBody(from: string, date: string, subject: string, text: string): string {
  const lines = [
    "---------- Пересланное письмо ----------",
    `От: ${from.trim() || "—"}`,
    `Дата: ${date.trim() || "—"}`,
    `Тема: ${subject.trim() || "без темы"}`,
  ]
  const trimmed = text.trim()
  const quoted = trimmed ? trimmed.split("\n").map((line) => `> ${line}`).join("\n") : ""
  return quoted ? `\n\n${lines.join("\n")}\n\n${quoted}` : `\n\n${lines.join("\n")}`
}

export function composeHref(user: MailboxUser, list: MailList = "inbox"): string {
  const tab = mailboxTabHref(user, list)
  return `${tab}${tab.includes("?") ? "&" : "?"}compose=1`
}

export const SUBMISSION_HOST = "vmd216914.contaboserver.net"
export const SUBMISSION_PORT = 587

export type ComposeDraft = {
  from: MailboxUser
  to: string
  subject: string
  body: string
  cc?: string[]
  bcc?: string[]
  attachments?: OutgoingMailFile[]
}

export type ComposeFailure = { ok: false; error: string }

const RECIPIENT = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function parseCopyList(
  value: string | undefined,
  kind: "cc" | "bcc",
): { ok: true; addresses: string[] } | ComposeFailure {
  const raw = value ?? ""
  const label = kind === "cc" ? "копии" : "скрытой копии"
  if (/[\r\n]/.test(raw)) return { ok: false, error: `Адрес ${label} не похож на почту.` }
  const addresses = raw
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
  if (addresses.length > 20) return { ok: false, error: `Слишком много адресов в поле ${label}.` }
  for (const address of addresses) {
    if (!RECIPIENT.test(address)) return { ok: false, error: `Адрес ${label} не похож на почту.` }
  }
  return { ok: true, addresses }
}

export function mailCopyFields(copies?: { cc?: string[]; bcc?: string[] }) {
  const cc = (copies?.cc ?? []).map((item) => item.trim()).filter(Boolean)
  const bcc = (copies?.bcc ?? []).map((item) => item.trim()).filter(Boolean)
  return {
    ...(cc.length > 0 ? { cc } : {}),
    ...(bcc.length > 0 ? { bcc } : {}),
  }
}

export function parseCompose(input: {
  from?: string
  to?: string
  cc?: string
  bcc?: string
  subject?: string
  body?: string
}): { ok: true; draft: ComposeDraft } | ComposeFailure {
  const from = (input.from ?? "").trim()
  if (!isMailboxUser(from)) return { ok: false, error: "Выберите ящик отправителя." }
  const to = (input.to ?? "").trim()
  if (!to) return { ok: false, error: "Укажите адрес получателя." }
  if (/[\r\n]/.test(to) || !RECIPIENT.test(to)) {
    return { ok: false, error: "Адрес получателя не похож на почту." }
  }
  const cc = parseCopyList(input.cc, "cc")
  if (!cc.ok) return cc
  const bcc = parseCopyList(input.bcc, "bcc")
  if (!bcc.ok) return bcc
  const subjectRaw = input.subject ?? ""
  const subject = subjectRaw.trim()
  if (!subject || /[\r\n]/.test(subjectRaw)) return { ok: false, error: "Укажите тему." }
  const body = (input.body ?? "").trim()
  if (!body) return { ok: false, error: "Напишите текст письма." }
  return { ok: true, draft: { from, to, cc: cc.addresses, bcc: bcc.addresses, subject, body } }
}

export type SubmissionSettings = {
  host: string
  port: number
  secure: false
  requireTLS: true
  authUser: string
  authPass: string
  from: string
}

export function prepareSubmission(
  draft: ComposeDraft,
  env: NodeJS.ProcessEnv,
): { ok: true; settings: SubmissionSettings } | ComposeFailure {
  const authPass = mailboxPassword(draft.from, env)
  if (!authPass) return { ok: false, error: "пароль ящика не передан странице" }
  return {
    ok: true,
    settings: {
      host: SUBMISSION_HOST,
      port: SUBMISSION_PORT,
      secure: false,
      requireTLS: true,
      authUser: draft.from,
      authPass,
      from: mailboxAddress(draft.from),
    },
  }
}

export function mailboxPassword(user: MailboxUser, env: NodeJS.ProcessEnv): string {
  if (user === "rechnungen") return (env.MAIL_READ_PASSWORD ?? "").trim()
  const key = `MAIL_PASSWORD_${user.toUpperCase().replaceAll(".", "_")}`
  return (env[key] ?? "").trim()
}

export function imapQuote(value: string): string {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`
}

export function imapTaggedResult(transcript: string, tag: string): "OK" | "NO" | "BAD" | null {
  const match = new RegExp(`(?:^|\\n)${tag} (OK|NO|BAD)\\b`, "i").exec(transcript.replace(/\r/g, ""))
  if (!match) return null
  return match[1].toUpperCase() as "OK" | "NO" | "BAD"
}

export function literalStep(transcript: string, tag: string): "wait" | "send" | "done" {
  if (imapTaggedResult(transcript, tag)) return "done"
  if (/(^|\n)\+/.test(transcript.replace(/\r/g, ""))) return "send"
  return "wait"
}

// Dovecot reads the counted bytes, then waits for a CRLF that is not part of that count.
export function literalWire(payload: Buffer): Buffer {
  return Buffer.concat([payload, Buffer.from("\r\n")])
}

export function parseImapUnseen(transcript: string): number | null {
  const match = /\bUNSEEN\s+(\d+)/i.exec(transcript)
  if (!match) return null
  const count = Number(match[1])
  return Number.isInteger(count) && count >= 0 ? count : null
}

function decodeBase64(data: string): Uint8Array {
  const buf = Buffer.from(data, "base64")
  return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength)
}

function decodeQuotedPrintable(data: string): Uint8Array {
  const bytes: number[] = []
  for (let index = 0; index < data.length; index += 1) {
    const char = data[index]
    if (char === "_") {
      bytes.push(0x20)
    } else if (char === "=" && index + 2 < data.length) {
      bytes.push(Number.parseInt(data.slice(index + 1, index + 3), 16))
      index += 2
    } else {
      bytes.push(char.charCodeAt(0))
    }
  }
  return Uint8Array.from(bytes)
}

export function decodeMimeHeader(value: string): string {
  return value
    .replace(/=\?([^?]+)\?([BbQq])\?([^?]*)\?=/g, (_all, charset: string, encoding: string, data: string) => {
      try {
        const bytes = encoding.toUpperCase() === "B" ? decodeBase64(data) : decodeQuotedPrintable(data)
        return new TextDecoder(charset).decode(bytes)
      } catch {
        return data
      }
    })
    .replace(/[ \t]{2,}/g, " ")
    .trim()
}

export function letterWhen(value: string): string {
  const text = value.trim()
  if (!text) return "—"
  const at = Date.parse(text)
  if (!Number.isFinite(at)) return text
  return new Intl.DateTimeFormat("de-DE", {
    timeZone: "Europe/Berlin",
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(at))
}

function headerField(raw: string, name: string): string {
  const unfolded = raw.replace(/\r\n/g, "\n").replace(/\n[ \t]+/g, " ")
  const match = new RegExp(`^${name}:[ \\t]*(.*)$`, "im").exec(unfolded)
  return match ? decodeMimeHeader(match[1]) : ""
}

export function parseImapFetch(transcript: string, now = Date.now()): MailFile[] {
  const text = transcript
  const files: MailFile[] = []
  let cursor = 0
  while (cursor < text.length) {
    const mark = text.indexOf(" FETCH (", cursor)
    if (mark < 0) break
    const literal = /\{(\d+)\}\r?\n/.exec(text.slice(mark))
    if (!literal || literal.index == null) {
      cursor = mark + 8
      continue
    }
    const size = Number(literal[1])
    const headerStart = mark + literal.index + literal[0].length
    const header = text.slice(headerStart, headerStart + size)
    const meta = text.slice(mark, mark + literal.index)
    const bytesMatch = /RFC822\.SIZE (\d+)/i.exec(meta)
    const dateMatch = /INTERNALDATE "([^"]+)"/i.exec(meta)
    const uidMatch = /\bUID (\d+)/i.exec(meta)
    const headerDate = Date.parse(headerField(header, "Date"))
    const internalDate = dateMatch ? Date.parse(dateMatch[1]) : Number.NaN
    const received = Number.isFinite(headerDate) ? headerDate : internalDate
    files.push({
      uid: uidMatch?.[1] ?? "",
      folder: /\\Seen\b/i.test(meta) ? "cur" : "new",
      ageMinutes: Number.isFinite(received) ? Math.max(0, Math.floor((now - received) / 60000)) : 0,
      at: Number.isFinite(received) ? received : 0,
      bytes: bytesMatch ? Number(bytesMatch[1]) : size,
      from: headerField(header, "From"),
      to: headerField(header, "To"),
      subject: headerField(header, "Subject"),
      date: headerField(header, "Date"),
      readable: header.length > 0,
    })
    cursor = headerStart + size
  }
  return files
}

export type ListedLetter = {
  uid: string
  from: string
  to: string
  subject: string
  date: string
  at: number
  body: string
  unread: boolean
  starred: boolean
  folder?: MailList
  returnPath?: string
  replyTo?: string
  sender?: string
  attachments?: Array<{ index: number; filename: string; contentType: string; size: number }>
  attachmentsPending?: boolean
}

export function imapRawMessages(transcript: string): string[] {
  const messages: string[] = []
  let cursor = 0
  while (cursor < transcript.length) {
    const mark = transcript.indexOf(" FETCH (", cursor)
    if (mark < 0) break
    const literal = /\{(\d+)\}\r?\n/.exec(transcript.slice(mark))
    if (!literal || literal.index == null) {
      cursor = mark + 8
      continue
    }
    const size = Number(literal[1])
    const start = mark + literal.index + literal[0].length
    if (!Number.isFinite(size) || start + size > transcript.length) break
    messages.push(transcript.slice(start, start + size))
    cursor = start + size
  }
  return messages
}

export function sentStamp(raw: string): string {
  return [
    headerField(raw, "From").toLowerCase(),
    headerField(raw, "To").toLowerCase(),
    headerField(raw, "Subject").toLowerCase(),
    headerField(raw, "Date").toLowerCase(),
  ].join("\n")
}

export function sentByMailbox(raw: string, user: MailboxUser): boolean {
  return headerField(raw, "From").toLowerCase().includes(mailboxAddress(user).toLowerCase())
}

export function sentCopiesToKeep(existing: string[], found: string[], user: MailboxUser): string[] {
  const seen = new Set(existing.map(sentStamp))
  const keep: string[] = []
  for (const raw of found) {
    if (!sentByMailbox(raw, user)) continue
    const stamp = sentStamp(raw)
    if (seen.has(stamp)) continue
    seen.add(stamp)
    keep.push(raw)
  }
  return keep
}

export function letterFlagged(flags: string): boolean {
  return /\\Flagged\b/i.test(flags)
}

export function starStoreCommand(uid: string, starred: boolean): string {
  return `UID STORE ${uid} ${starred ? "+" : "-"}FLAGS (\\Flagged)`
}

export function imapFetchDone(transcript: string, tag: string): boolean {
  let cursor = 0
  while (cursor < transcript.length) {
    let lineEnd = transcript.indexOf("\n", cursor)
    if (lineEnd < 0) lineEnd = transcript.length
    const line = transcript.slice(cursor, lineEnd).replace(/\r$/, "")
    const literal = /\{(\d+)\}$/.exec(line)
    if (literal && lineEnd < transcript.length) {
      cursor = lineEnd + 1 + Number(literal[1])
      continue
    }
    if (line.startsWith(tag) && /^ (OK|NO|BAD)\b/i.test(line.slice(tag.length))) return true
    if (lineEnd >= transcript.length) return false
    cursor = lineEnd + 1
  }
  return false
}

export function parseListedLetters(transcript: string): ListedLetter[] {
  const letters: ListedLetter[] = []
  let cursor = 0
  while (cursor < transcript.length) {
    const mark = transcript.indexOf(" FETCH (", cursor)
    if (mark < 0) break
    const literal = /\{(\d+)\}\r?\n/.exec(transcript.slice(mark))
    if (!literal || literal.index == null) {
      cursor = mark + 8
      continue
    }
    const size = Number(literal[1])
    const start = mark + literal.index + literal[0].length
    if (!Number.isFinite(size) || start + size > transcript.length) break
    const raw = transcript.slice(start, start + size)
    const meta = transcript.slice(mark, mark + literal.index)
    const uid = /\bUID (\d+)/.exec(meta)?.[1] ?? ""
    const at = Date.parse(headerField(raw, "Date"))
    if (uid) {
      letters.push({
        uid,
        from: headerField(raw, "From"),
        to: headerField(raw, "To"),
        subject: headerField(raw, "Subject").trim() || "без темы",
        date: headerField(raw, "Date"),
        at: Number.isFinite(at) ? at : 0,
        body: letterBody(raw),
        unread: !/\\Seen\b/i.test(meta),
        starred: letterFlagged(meta),
        returnPath: headerField(raw, "Return-Path"),
        replyTo: headerField(raw, "Reply-To"),
        sender: headerField(raw, "Sender"),
        attachments: attachmentInfos(raw),
        attachmentsPending: /multipart\/mixed/i.test(headerField(raw, "Content-Type")) && attachmentInfos(raw).length === 0,
      })
    }
    cursor = start + size
  }
  return letters.sort((left, right) => right.at - left.at)
}

export function unreadBadge(count: number | null): string {
  return count == null ? "—" : String(count)
}

export type MailFolder = "new" | "cur" | "tmp"

export type MailFile = {
  uid?: string
  folder: MailFolder
  ageMinutes: number
  at?: number
  bytes: number
  from: string
  to?: string
  subject: string
  date: string
  readable: boolean
}

export type MailState = "pending" | "seen" | "stuck" | "writing" | "broken"

export type MailRow = {
  uid: string
  from: string
  to: string
  subject: string
  date: string
  at: number
  state: MailState
  folder: MailFolder
}

export type MailFolders = Record<MailFolder, boolean>

const STATE_ORDER: Record<MailState, number> = {
  stuck: 0,
  writing: 1,
  broken: 2,
  pending: 3,
  seen: 4,
}

export function classifyFile(file: MailFile): MailRow {
  const uid = file.uid ?? ""
  const at = file.at ?? 0
  const to = file.to ?? ""
  if (file.folder === "tmp") {
    return {
      uid,
      from: "",
      to,
      subject: "запись письма не закончилась",
      date: "",
      at,
      state: file.ageMinutes >= STUCK_AFTER_MINUTES ? "stuck" : "writing",
      folder: file.folder,
    }
  }
  if (!file.readable) {
    return {
      uid,
      from: "",
      to,
      subject: "заголовок не прочитался",
      date: "",
      at,
      state: "broken",
      folder: file.folder,
    }
  }
  return {
    uid,
    from: file.from,
    to,
    subject: file.subject.trim() || "без темы",
    date: file.date,
    at,
    state: file.folder === "new" ? "pending" : "seen",
    folder: file.folder,
  }
}

function letterBody(raw: string): string {
  try {
    return letterText(raw).slice(0, 100_000)
  } catch {
    return ""
  }
}

function latin1Bytes(value: string): Uint8Array {
  const bytes = new Uint8Array(value.length)
  for (let index = 0; index < value.length; index += 1) bytes[index] = value.charCodeAt(index) & 0xff
  return bytes
}

function decodeTransfer(value: string, encoding: string): Uint8Array {
  const compact = value.replace(/\r\n/g, "\n")
  const kind = encoding.toLowerCase() || guessedTransfer(compact)
  if (kind === "base64") return decodeBase64(compact.replace(/\s/g, ""))
  if (kind !== "quoted-printable") return latin1Bytes(compact)
  const bytes: number[] = []
  for (let index = 0; index < compact.length; index += 1) {
    const char = compact[index]
    if (char === "=" && compact[index + 1] === "\n") {
      index += 1
    } else if (char === "=" && index + 2 < compact.length) {
      const byte = Number.parseInt(compact.slice(index + 1, index + 3), 16)
      if (Number.isFinite(byte)) bytes.push(byte)
      index += 2
    } else {
      bytes.push(char.charCodeAt(0) & 0xff)
    }
  }
  return Uint8Array.from(bytes)
}

function charsetName(header: string): string {
  return normalizeCharset(/charset="?([^";\s]+)/i.exec(header)?.[1] || "utf-8")
}

function normalizeCharset(value: string) {
  const name = value.trim().toLowerCase().replace(/_/g, "-")
  if (name === "utf8" || name === "utf-8") return "utf-8"
  if (name === "latin1" || name === "latin-1" || name === "iso8859-1" || name === "iso-8859-1" || name === "cp1252" || name === "windows-1252") return "windows-1252"
  if (name === "cp1251" || name === "windows-1251") return "windows-1251"
  if (name === "koi8r" || name === "koi8-r") return "koi8-r"
  return name
}

function textFromBytes(bytes: Uint8Array, charset: string, html: boolean): string {
  return readableLetter(decodeMailBytes(bytes, charset), html)
}

function decodeMailBytes(bytes: Uint8Array, charset: string) {
  const primary = decodeCharset(bytes, charset)
  if (!looksBroken(primary)) return primary
  for (const next of ["utf-8", "windows-1251", "windows-1252", "koi8-r"]) {
    if (next === charset) continue
    const text = decodeCharset(bytes, next)
    if (!looksBroken(text)) return text
  }
  return primary
}

function decodeCharset(bytes: Uint8Array, charset: string) {
  try {
    return new TextDecoder(charset).decode(bytes)
  } catch {
    return new TextDecoder("utf-8").decode(bytes)
  }
}

function looksBroken(text: string) {
  if (!text) return false
  if (text.includes("\uFFFD")) return true
  const marks = text.match(/Ã.|Â.|Ð.|Ñ.|â€/g)?.length ?? 0
  return marks >= 2
}

function guessedTransfer(value: string) {
  const compact = value.replace(/\s/g, "")
  const lines = value.trim().split("\n")
  const base64Lines = lines.every((line) => /^[A-Za-z0-9+/]+={0,2}$/.test(line.trim()) && line.trim().length >= 16)
  if (base64Lines && compact.length % 4 === 0 && /[+/=]/.test(compact)) return "base64"
  if (/=[0-9A-Fa-f]{2}/.test(value) && (value.match(/=[0-9A-Fa-f]{2}/g)?.length ?? 0) >= 2) return "quoted-printable"
  return ""
}

const NAMED_MARKS: Record<string, string> = {
  nbsp: " ",
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  auml: "ä",
  ouml: "ö",
  uuml: "ü",
  Auml: "Ä",
  Ouml: "Ö",
  Uuml: "Ü",
  szlig: "ß",
  euro: "€",
  zwnj: "",
  zwj: "",
  shy: "",
  ndash: "–",
  mdash: "—",
}

export function readableLetter(text: string, html = false): string {
  const marked = html || /<\/?[a-z][^>\n]*>/i.test(text) || /&(#x?[0-9a-f]+|[a-z]+);/i.test(text)
  if (!marked) return text.trim()
  const plain = text
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|tr|h[1-6]|li|blockquote|table)>/gi, "\n")
    .replace(/<li[^>]*>/gi, "\n")
    .replace(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_match, href: string, label: string) => {
      const words = label.replace(/<[^>]+>/g, "").trim()
      if (!/^https?:\/\//i.test(href) || words.includes(href)) return words
      return words ? `${words} ${href}` : href
    })
    .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (entity, body: string) => markFromEntity(body) ?? entity)
    .replace(/<[^>]+>/g, "")
  return plain
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim()
}

function markFromEntity(body: string): string | null {
  if (body.startsWith("#x") || body.startsWith("#X")) {
    const code = Number.parseInt(body.slice(2), 16)
    return code > 0 && code < 0x110000 ? String.fromCodePoint(code) : ""
  }
  if (body.startsWith("#")) {
    const code = Number(body.slice(1))
    return code > 0 && code < 0x110000 ? String.fromCodePoint(code) : ""
  }
  return NAMED_MARKS[body] ?? null
}

export function letterText(raw: string): string {
  const message = raw.replace(/\r\n/g, "\n").replace(/^\n/, "")
  const splitAt = message.indexOf("\n\n")
  const header = splitAt < 0 ? message : message.slice(0, splitAt)
  const body = splitAt < 0 ? "" : message.slice(splitAt + 2)
  const type = headerField(header, "Content-Type")
  const encoding = headerField(header, "Content-Transfer-Encoding")
  if (/multipart\//i.test(type)) {
    const boundary = /boundary="?([^";]+)"?/i.exec(type)?.[1]
    if (!boundary) return textFromBytes(decodeTransfer(body, encoding), charsetName(type), /html/i.test(type))
    let html = ""
    for (const part of body.split(`--${boundary}`)) {
      const trimmed = part.replace(/^\n/, "")
      if (!trimmed.trim() || trimmed.startsWith("--")) continue
      const partSplit = trimmed.indexOf("\n\n")
      const partHeader = partSplit < 0 ? trimmed : trimmed.slice(0, partSplit)
      const partBody = partSplit < 0 ? "" : trimmed.slice(partSplit + 2).replace(/\n$/, "")
      const partType = headerField(partHeader, "Content-Type")
      if (/multipart\//i.test(partType)) {
        const nested = letterText(`${partHeader}\n\n${partBody}`)
        if (nested) return nested
        continue
      }
      const decoded = decodeTransfer(partBody, headerField(partHeader, "Content-Transfer-Encoding"))
      if (/text\/plain/i.test(partType) || (!partType && !html)) {
        const plain = textFromBytes(decoded, charsetName(partHeader), false)
        if (plain) return plain
        continue
      }
      if (/text\/html/i.test(partType)) html = textFromBytes(decoded, charsetName(partHeader), true)
    }
    return html
  }
  return textFromBytes(decodeTransfer(body, encoding), charsetName(header), /text\/html/i.test(type))
}

export function sortRows(rows: MailRow[]): MailRow[] {
  return [...rows].sort((left, right) => right.at - left.at || STATE_ORDER[left.state] - STATE_ORDER[right.state])
}

export function sentRfc822(
  from: string,
  to: string,
  subject: string,
  body: string,
  date = new Date(),
  copies?: { cc?: string[]; bcc?: string[] },
  attachments: OutgoingMailFile[] = [],
): string {
  const encodedSubject = /^[\x20-\x7e]*$/.test(subject)
    ? subject
    : `=?UTF-8?B?${Buffer.from(subject, "utf8").toString("base64")}?=`
  const fields = mailCopyFields(copies)
  const headers = [`From: ${from}`, `To: ${to}`]
  if (fields.cc) headers.push(`Cc: ${fields.cc.join(", ")}`)
  if (fields.bcc) headers.push(`Bcc: ${fields.bcc.join(", ")}`)
  headers.push(`Subject: ${encodedSubject}`, `Date: ${date.toUTCString().replace("GMT", "+0000")}`, "MIME-Version: 1.0")
  if (attachments.length === 0) {
    headers.push("Content-Type: text/plain; charset=utf-8", "Content-Transfer-Encoding: 8bit", "", body.replace(/\r?\n/g, "\r\n"), "")
    return headers.join("\r\n")
  }
  const boundary = "broetli-mail"
  headers.push(`Content-Type: multipart/mixed; boundary="${boundary}"`, "")
  const parts = [
    `--${boundary}`,
    "Content-Type: text/plain; charset=utf-8",
    "Content-Transfer-Encoding: 8bit",
    "",
    body.replace(/\r?\n/g, "\r\n"),
  ]
  for (const file of attachments) {
    parts.push(
      `--${boundary}`,
      `Content-Type: ${file.contentType}; name="${file.filename}"`,
      "Content-Transfer-Encoding: base64",
      `Content-Disposition: attachment; filename="${file.filename}"`,
      "",
      Buffer.from(file.bytes).toString("base64").replace(/(.{76})/g, "$1\r\n"),
    )
  }
  parts.push(`--${boundary}--`, "")
  return `${headers.join("\r\n")}\r\n${parts.join("\r\n")}`
}

export function folderLine(folders: MailFolders): string {
  const part = (name: MailFolder, present: boolean) => (present ? `${name} есть` : `${name} нет`)
  return [part("new", folders.new), part("cur", folders.cur), part("tmp", folders.tmp)].join(", ")
}

export function mxPointsHere(addresses: string[], serverIp = SERVER_IP): boolean {
  return addresses.some((address) => address === serverIp)
}

export function hideSecret(text: string, secret: string): string {
  if (!secret) return text
  return text.split(secret).join("")
}

export function emptyInboxText(sshOk: boolean, mxHere: boolean): string {
  if (!sshOk) return "Список писем не загрузился."
  if (!mxHere) {
    return "В ящике писем нет. Счёт, отправленный на этот адрес, сюда не попадёт, пока почта домена идёт через Cloudflare."
  }
  return "В ящике писем нет."
}

export function mailBanner(input: {
  sshOk: boolean
  sshError: string
  mxHere: boolean
  mx: string[]
  mailbox?: string
}): { tone: "warn" | "ok"; text: string } {
  if (!input.sshOk) {
    return {
      tone: "warn",
      text: "Ящик сейчас не прочитался: " + (input.sshError || "нет доступа"),
    }
  }
  if (!input.mxHere && input.mx.length === 0) {
    return {
      tone: "warn",
      text: "Не удалось проверить, куда DNS отправляет почту broetli.com.",
    }
  }
  if (!input.mxHere) {
    const mailbox = input.mailbox ?? MAILBOX
    return {
      tone: "warn",
      text:
        "Письма из интернета на " +
        mailbox +
        " сюда не приходят. Почта broetli.com в DNS идёт через Cloudflare (" +
        input.mx.join(", ") +
        "), а не на этот сервер.",
    }
  }
  return { tone: "ok", text: "Почта домена направлена на этот сервер." }
}

export type MailSnapshot = {
  folders: MailFolders
  files: MailFile[]
}

const FOLDERS: MailFolder[] = ["new", "cur", "tmp"]

export function parseSnapshot(raw: string): MailSnapshot | null {
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return null
  }
  if (!data || typeof data !== "object") return null
  const record = data as { folders?: unknown; files?: unknown }
  if (!record.folders || typeof record.folders !== "object" || !Array.isArray(record.files)) return null
  const source = record.folders as Record<string, unknown>
  const files: MailFile[] = []
  for (const item of record.files) {
    if (!item || typeof item !== "object") return null
    const file = item as Record<string, unknown>
    if (!FOLDERS.includes(file.folder as MailFolder)) return null
    if (typeof file.ageMinutes !== "number" || !Number.isFinite(file.ageMinutes)) return null
    files.push({
      folder: file.folder as MailFolder,
      ageMinutes: file.ageMinutes,
      bytes: typeof file.bytes === "number" ? file.bytes : 0,
      from: typeof file.from === "string" ? file.from : "",
      to: typeof file.to === "string" ? file.to : "",
      at: typeof file.at === "number" && Number.isFinite(file.at) ? file.at : 0,
      subject: typeof file.subject === "string" ? file.subject : "",
      date: typeof file.date === "string" ? file.date : "",
      readable: file.readable === true,
    })
  }
  return {
    folders: {
      new: source.new === true,
      cur: source.cur === true,
      tmp: source.tmp === true,
    },
    files,
  }
}

export type MailView = {
  checkedAt: string
  mailbox: string
  maildir: string
  mx: string[]
  mxHere: boolean
  sshOk: boolean
  sshError: string
  folders: MailFolders
  rows: MailRow[]
  banner: { tone: "warn" | "ok"; text: string }
  folderLine: string
}

const EMPTY_FOLDERS: MailFolders = { new: false, cur: false, tmp: false }

export function buildMailView(input: {
  checkedAt: string
  sshOk: boolean
  sshError: string
  mx: string[]
  addresses: string[]
  snapshot: MailSnapshot | null
  mailbox?: string
  maildir?: string
}): MailView {
  const folders = input.snapshot?.folders ?? EMPTY_FOLDERS
  const rows = sortRows((input.snapshot?.files ?? []).map(classifyFile))
  const mxHere = mxPointsHere(input.addresses)
  const mailbox = input.mailbox ?? MAILBOX
  return {
    checkedAt: input.checkedAt,
    mailbox,
    maildir: input.maildir ?? MAILDIR,
    mx: input.mx,
    mxHere,
    sshOk: input.sshOk,
    sshError: input.sshError,
    folders,
    rows,
    banner: mailBanner({
      sshOk: input.sshOk,
      sshError: input.sshError,
      mxHere,
      mx: input.mx,
      mailbox,
    }),
    folderLine: folderLine(folders),
  }
}
