export const MAILBOX_USERS = ["rechnungen", "info", "evgenii.esaulko", "tarasbulba"] as const
export type MailboxUser = (typeof MAILBOX_USERS)[number]

export const MAILBOX = "rechnungen@broetli.com"
export const MAILDIR = "/home/rechnungen/Maildir"
export const SERVER_IP = "95.111.236.145"
export const STUCK_AFTER_MINUTES = 15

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

export function mailboxTabHref(user: MailboxUser): string {
  return user === "rechnungen" ? "/mail" : `/mail?box=${user}`
}

export function composeHref(user: MailboxUser): string {
  const tab = mailboxTabHref(user)
  return tab.includes("?") ? `${tab}&compose=1` : `${tab}?compose=1`
}

export const SUBMISSION_HOST = "vmd216914.contaboserver.net"
export const SUBMISSION_PORT = 587

export type ComposeDraft = {
  from: MailboxUser
  to: string
  subject: string
  body: string
}

export type ComposeFailure = { ok: false; error: string }

const RECIPIENT = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function parseCompose(input: {
  from?: string
  to?: string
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
  const subjectRaw = input.subject ?? ""
  const subject = subjectRaw.trim()
  if (!subject || /[\r\n]/.test(subjectRaw)) return { ok: false, error: "Укажите тему." }
  const body = (input.body ?? "").trim()
  if (!body) return { ok: false, error: "Напишите текст письма." }
  return { ok: true, draft: { from, to, subject, body } }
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
    const received = dateMatch ? Date.parse(dateMatch[1]) : Number.NaN
    files.push({
      folder: /\\Seen\b/i.test(meta) ? "cur" : "new",
      ageMinutes: Number.isFinite(received) ? Math.max(0, Math.floor((now - received) / 60000)) : 0,
      bytes: bytesMatch ? Number(bytesMatch[1]) : size,
      from: headerField(header, "From"),
      subject: headerField(header, "Subject"),
      date: headerField(header, "Date"),
      readable: header.length > 0,
    })
    cursor = headerStart + size
  }
  return files
}

export function unreadBadge(count: number | null): string {
  return count == null ? "—" : String(count)
}

export type MailFolder = "new" | "cur" | "tmp"

export type MailFile = {
  folder: MailFolder
  ageMinutes: number
  bytes: number
  from: string
  subject: string
  date: string
  readable: boolean
}

export type MailState = "pending" | "seen" | "stuck" | "writing" | "broken"

export type MailRow = {
  from: string
  subject: string
  date: string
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
  if (file.folder === "tmp") {
    return {
      from: "",
      subject: "запись письма не закончилась",
      date: "",
      state: file.ageMinutes >= STUCK_AFTER_MINUTES ? "stuck" : "writing",
      folder: file.folder,
    }
  }
  if (!file.readable) {
    return {
      from: "",
      subject: "заголовок не прочитался",
      date: "",
      state: "broken",
      folder: file.folder,
    }
  }
  return {
    from: file.from,
    subject: file.subject.trim() || "без темы",
    date: file.date,
    state: file.folder === "new" ? "pending" : "seen",
    folder: file.folder,
  }
}

export function sortRows(rows: MailRow[]): MailRow[] {
  return [...rows].sort((left, right) => STATE_ORDER[left.state] - STATE_ORDER[right.state])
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
