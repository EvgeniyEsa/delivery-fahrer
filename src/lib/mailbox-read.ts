import { Resolver } from "node:dns/promises"
import tls from "node:tls"

import {
  buildMailView,
  hideSecret,
  imapFetchDone,
  imapQuote,
  imapTaggedResult,
  literalStep,
  literalWire,
  MAILBOX_USERS,
  mailboxAddress,
  mailboxDir,
  decodeMimeHeader,
  letterText,
  mailboxPassword,
  SENT_FOLDER,
  sentRfc822,
  SPAM_FOLDER,
  TRASH_FOLDER,
  type ComposeDraft,
  type MailList,
  mailUid,
  parseImapFetch,
  parseListedLetters,
  imapRawMessages,
  sentCopiesToKeep,
  starStoreCommand,
  parseImapUnseen,
  type ListedLetter,
  type MailboxUser,
  type MailSnapshot,
  type MailView,
} from "./mailbox.ts"
import { attachmentInfos } from "./mail-attachments.ts"

const IMAP_HOST = "vmd216914.contaboserver.net"
const IMAP_PORT = 993
const MX_CACHE_MS = 10 * 60 * 1000
const LIST_HEADERS =
  "FETCH 1:* (UID FLAGS INTERNALDATE BODY.PEEK[HEADER.FIELDS (FROM TO SUBJECT DATE RETURN-PATH REPLY-TO SENDER CONTENT-TYPE)])"

let mxCache: { at: number; value: { mx: string[]; addresses: string[] } } | null = null

async function lookupMx(): Promise<{ mx: string[]; addresses: string[] }> {
  if (mxCache && Date.now() - mxCache.at < MX_CACHE_MS) return mxCache.value
  const resolver = new Resolver()
  resolver.setServers(["1.1.1.1"])
  try {
    const records = await resolver.resolveMx("broetli.com")
    const mx = [...records]
      .sort((left, right) => left.priority - right.priority)
      .map((record) => `${record.priority} ${record.exchange.replace(/\.$/, "")}`)
    const addresses: string[] = []
    for (const record of records) {
      try {
        addresses.push(...(await resolver.resolve4(record.exchange)))
      } catch {
        // This MX host has no IPv4 address.
      }
    }
    const value = { mx, addresses }
    mxCache = { at: Date.now(), value }
    return value
  } catch {
    const value = { mx: [], addresses: [] }
    mxCache = { at: Date.now(), value }
    return value
  }
}

function imapExchange(socket: tls.TLSSocket, tag: string, command: string): Promise<string> {
  return new Promise((resolve, reject) => {
    let buf = ""
    const timer = setTimeout(() => {
      cleanup()
      reject(new Error("сервер почты не ответил"))
    }, 8000)
    const onData = (chunk: Buffer) => {
      buf += chunk.toString("utf8")
      if (imapTaggedResult(buf, tag)) {
        cleanup()
        resolve(buf)
      }
    }
    const onError = (error: Error) => {
      cleanup()
      reject(error)
    }
    const cleanup = () => {
      clearTimeout(timer)
      socket.off("data", onData)
      socket.off("error", onError)
    }
    socket.on("data", onData)
    socket.on("error", onError)
    socket.write(`${tag} ${command}\r\n`)
  })
}

export async function unseenCount(user: MailboxUser, password: string): Promise<number | null> {
  if (!password) return null
  const socket = tls.connect({
    host: IMAP_HOST,
    port: IMAP_PORT,
    servername: IMAP_HOST,
    rejectUnauthorized: true,
  })
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("сервер почты не ответил")), 8000)
      socket.once("secureConnect", () => {
        clearTimeout(timer)
        resolve()
      })
      socket.once("error", (error) => {
        clearTimeout(timer)
        reject(error)
      })
    })
    const login = await imapExchange(socket, "a1", `LOGIN ${imapQuote(user)} ${imapQuote(password)}`)
    if (imapTaggedResult(login, "a1") !== "OK") return null
    const status = await imapExchange(socket, "a2", "STATUS INBOX (UNSEEN)")
    if (imapTaggedResult(status, "a2") !== "OK") return null
    return parseImapUnseen(status)
  } catch (caught) {
    const message = caught instanceof Error ? caught.message : ""
    if (hideSecret(message, password) !== message) return null
    return null
  } finally {
    socket.end("a3 LOGOUT\r\n")
    socket.destroy()
  }
}

const READY_FOLDERS = { new: true, cur: true, tmp: true }

async function imapSnapshot(
  user: MailboxUser,
  password: string,
  list: MailList = "inbox",
): Promise<MailSnapshot | "auth" | "down"> {
  const socket = tls.connect({
    host: IMAP_HOST,
    port: IMAP_PORT,
    servername: IMAP_HOST,
    rejectUnauthorized: true,
  })
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("сервер почты не ответил")), 8000)
      socket.once("secureConnect", () => {
        clearTimeout(timer)
        resolve()
      })
      socket.once("error", (error) => {
        clearTimeout(timer)
        reject(error)
      })
    })
    const login = await imapExchange(socket, "a1", `LOGIN ${imapQuote(user)} ${imapQuote(password)}`)
    if (imapTaggedResult(login, "a1") !== "OK") return "auth"
    const box = list === "sent" ? SENT_FOLDER : "INBOX"
    const selected = await imapExchange(socket, "a2", `SELECT ${box}`)
    if (imapTaggedResult(selected, "a2") !== "OK") {
      if (list === "sent") return { folders: READY_FOLDERS, files: [] }
      return "down"
    }
    const exists = /\* (\d+) EXISTS/i.exec(selected)
    const count = exists ? Number(exists[1]) : 0
    if (count === 0) return { folders: READY_FOLDERS, files: [] }
    const fetched = await imapExchange(
      socket,
      "a3",
      "FETCH 1:* (UID FLAGS INTERNALDATE RFC822.SIZE BODY.PEEK[HEADER.FIELDS (FROM TO SUBJECT DATE)])",
    )
    if (imapTaggedResult(fetched, "a3") !== "OK") return "down"
    return { folders: READY_FOLDERS, files: parseImapFetch(fetched) }
  } catch {
    return "down"
  } finally {
    socket.end("a4 LOGOUT\r\n")
    socket.destroy()
  }
}

export async function unreadCounts(env: NodeJS.ProcessEnv = process.env): Promise<Record<MailboxUser, number | null>> {
  const pairs = await Promise.all(
    MAILBOX_USERS.map(async (user) => [user, await unseenCount(user, mailboxPassword(user, env))] as const),
  )
  return Object.fromEntries(pairs) as Record<MailboxUser, number | null>
}

export async function loadMailbox(
  user: MailboxUser = "rechnungen",
  env: NodeJS.ProcessEnv = process.env,
  list: MailList = "inbox",
): Promise<MailView> {
  const password = mailboxPassword(user, env)
  const checkedAt = new Date().toISOString()
  const dns = await lookupMx()
  const mailbox = mailboxAddress(user)
  const maildir = mailboxDir(user)
  if (!password) {
    return buildMailView({
      checkedAt,
      sshOk: false,
      sshError: "пароль ящика не передан странице",
      mx: dns.mx,
      addresses: dns.addresses,
      snapshot: null,
      mailbox,
      maildir,
    })
  }
  const snapshot = await imapSnapshot(user, password, list)
  if (snapshot === "auth") {
    return buildMailView({
      checkedAt,
      sshOk: false,
      sshError: "пароль ящика не подошёл",
      mx: dns.mx,
      addresses: dns.addresses,
      snapshot: null,
      mailbox,
      maildir,
    })
  }
  if (snapshot === "down") {
    return buildMailView({
      checkedAt,
      sshOk: false,
      sshError: "сервер почты не ответил",
      mx: dns.mx,
      addresses: dns.addresses,
      snapshot: null,
      mailbox,
      maildir,
    })
  }
  return buildMailView({
    checkedAt,
    sshOk: true,
    sshError: "",
    mx: dns.mx,
    addresses: dns.addresses,
    snapshot,
    mailbox,
    maildir,
  })
}

export type LetterView = {
  uid: string
  from: string
  to: string
  subject: string
  date: string
  body: string
}

async function openImap(user: MailboxUser, password: string): Promise<tls.TLSSocket | "auth" | "down"> {
  const socket = tls.connect({
    host: IMAP_HOST,
    port: IMAP_PORT,
    servername: IMAP_HOST,
    rejectUnauthorized: true,
  })
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("сервер почты не ответил")), 8000)
      socket.once("secureConnect", () => {
        clearTimeout(timer)
        resolve()
      })
      socket.once("error", (error) => {
        clearTimeout(timer)
        reject(error)
      })
    })
    const login = await imapExchange(socket, "a1", `LOGIN ${imapQuote(user)} ${imapQuote(password)}`)
    if (imapTaggedResult(login, "a1") !== "OK") {
      socket.end("a0 LOGOUT\r\n")
      socket.destroy()
      return "auth"
    }
    return socket
  } catch {
    socket.destroy()
    return "down"
  }
}

function imapFailure(result: "auth" | "down"): string {
  return result === "auth" ? "пароль ящика не подошёл" : "сервер почты не ответил"
}

function imapExchangeBuffer(socket: tls.TLSSocket, tag: string, command: string, timeoutMs = 8000): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    const timer = setTimeout(() => {
      cleanup()
      reject(new Error("сервер почты не ответил"))
    }, timeoutMs)
    const onData = (chunk: Buffer) => {
      chunks.push(chunk)
      const joined = Buffer.concat(chunks)
      if (imapFetchDone(joined.toString("latin1"), tag)) {
        cleanup()
        resolve(joined)
      }
    }
    const onError = (error: Error) => {
      cleanup()
      reject(error)
    }
    const cleanup = () => {
      clearTimeout(timer)
      socket.off("data", onData)
      socket.off("error", onError)
    }
    socket.on("data", onData)
    socket.on("error", onError)
    socket.write(`${tag} ${command}\r\n`)
  })
}

function firstLiteral(buffer: Buffer): string {
  const text = buffer.toString("latin1")
  const mark = text.indexOf(" FETCH (")
  if (mark < 0) return ""
  const literal = /\{(\d+)\}\r?\n/.exec(text.slice(mark))
  if (!literal || literal.index == null) return ""
  const start = mark + literal.index + literal[0].length
  return buffer.subarray(start, start + Number(literal[1])).toString("latin1")
}

export async function loadConversation(
  user: MailboxUser,
  env: NodeJS.ProcessEnv = process.env,
  list: MailList = "inbox",
): Promise<ListedLetter[] | null> {
  const [inbox, sent] = await Promise.all([loadLetters(user, env, "inbox"), loadLetters(user, env, "sent")])
  if (list === "inbox" && !inbox) return null
  if (list === "sent" && !sent && !inbox) return null
  return [
    ...(inbox ?? []).map((letter) => ({ ...letter, folder: "inbox" as const })),
    ...(sent ?? []).map((letter) => ({ ...letter, folder: "sent" as const })),
  ]
}

export async function loadLetters(
  user: MailboxUser,
  env: NodeJS.ProcessEnv = process.env,
  list: MailList = "inbox",
): Promise<ListedLetter[] | null> {
  const password = mailboxPassword(user, env)
  if (!password) return null
  const opened = await openImap(user, password)
  if (opened === "auth" || opened === "down") return null
  try {
    const box = list === "sent" ? SENT_FOLDER : "INBOX"
    const selected = await imapExchange(opened, "d1", `SELECT ${box}`)
    if (imapTaggedResult(selected, "d1") !== "OK") return list === "sent" ? [] : null
    const exists = /\* (\d+) EXISTS/i.exec(selected)
    if (!exists || Number(exists[1]) === 0) return []
    const fetched = await imapExchangeBuffer(opened, "d2", LIST_HEADERS, 20_000)
    if (imapTaggedResult(fetched.toString("latin1"), "d2") !== "OK") return null
    return parseListedLetters(fetched.toString("latin1"))
  } catch {
    return null
  } finally {
    opened.end("d3 LOGOUT\r\n")
    opened.destroy()
  }
}

export async function loadOpenedLetter(
  user: MailboxUser,
  uid: string,
  env: NodeJS.ProcessEnv = process.env,
  list: MailList = "inbox",
): Promise<
  | { ok: true; body: string; attachments: Array<{ index: number; filename: string; contentType: string; size: number }> }
  | { ok: false; error: string }
> {
  const raw = await fetchLetterRaw(user, uid, env, list)
  if (!raw) return { ok: false, error: "Письмо не найдено." }
  return {
    ok: true,
    body: letterText(raw).slice(0, 100_000),
    attachments: attachmentInfos(raw),
  }
}

export async function openedMailboxView(
  user: MailboxUser,
  letters: ListedLetter[] | null,
  env: NodeJS.ProcessEnv = process.env,
): Promise<MailView> {
  const checkedAt = new Date().toISOString()
  const dns = await lookupMx()
  const password = mailboxPassword(user, env)
  const sshOk = Boolean(password) && letters !== null
  const sshError = !password
    ? "пароль ящика не передан странице"
    : letters === null
      ? "сервер почты не ответил"
      : ""
  return buildMailView({
    checkedAt,
    sshOk,
    sshError,
    mx: dns.mx,
    addresses: dns.addresses,
    snapshot: sshOk ? { folders: READY_FOLDERS, files: [] } : null,
    mailbox: mailboxAddress(user),
    maildir: mailboxDir(user),
  })
}

export async function fetchLetterRaw(
  user: MailboxUser,
  uid: string,
  env: NodeJS.ProcessEnv = process.env,
  list: MailList = "inbox",
): Promise<string | null> {
  if (!mailUid(uid)) return null
  const password = mailboxPassword(user, env)
  if (!password) return null
  const opened = await openImap(user, password)
  if (opened === "auth" || opened === "down") return null
  try {
    const box = list === "sent" ? SENT_FOLDER : "INBOX"
    const selected = await imapExchange(opened, "a1", `SELECT ${box}`)
    if (imapTaggedResult(selected, "a1") !== "OK") return null
    const fetched = await imapExchangeBuffer(opened, "a2", `UID FETCH ${uid} (BODY.PEEK[])`)
    if (imapTaggedResult(fetched.toString("latin1"), "a2") !== "OK") return null
    return firstLiteral(fetched) || null
  } catch {
    return null
  } finally {
    opened.end("a3 LOGOUT\r\n")
    opened.destroy()
  }
}

export async function markLetterStarred(
  user: MailboxUser,
  uid: string,
  starred: boolean,
  env: NodeJS.ProcessEnv = process.env,
  list: MailList = "inbox",
): Promise<boolean> {
  if (!mailUid(uid)) return false
  const password = mailboxPassword(user, env)
  if (!password) return false
  const opened = await openImap(user, password)
  if (opened === "auth" || opened === "down") return false
  try {
    const box = list === "sent" ? SENT_FOLDER : "INBOX"
    const selected = await imapExchange(opened, "f1", `SELECT ${box}`)
    if (imapTaggedResult(selected, "f1") !== "OK") return false
    const stored = await imapExchange(opened, "f2", starStoreCommand(uid, starred))
    return imapTaggedResult(stored, "f2") === "OK"
  } catch {
    return false
  } finally {
    opened.end("f3 LOGOUT\r\n")
    opened.destroy()
  }
}

export async function markLetterSeen(
  user: MailboxUser,
  uid: string,
  env: NodeJS.ProcessEnv = process.env,
  list: MailList = "inbox",
): Promise<void> {
  if (!mailUid(uid)) return
  const password = mailboxPassword(user, env)
  if (!password) return
  const opened = await openImap(user, password)
  if (opened === "auth" || opened === "down") return
  try {
    const box = list === "sent" ? SENT_FOLDER : "INBOX"
    const selected = await imapExchange(opened, "v1", `SELECT ${box}`)
    if (imapTaggedResult(selected, "v1") !== "OK") return
    await imapExchange(opened, "v2", `UID STORE ${uid} +FLAGS (\\Seen)`)
  } catch {
    return
  } finally {
    opened.end("v3 LOGOUT\r\n")
    opened.destroy()
  }
}

export async function readLetter(
  user: MailboxUser,
  uid: string,
  env: NodeJS.ProcessEnv = process.env,
  list: MailList = "inbox",
): Promise<{ ok: true; letter: LetterView } | { ok: false; error: string }> {
  if (!mailUid(uid)) return { ok: false, error: "Письмо не найдено." }
  const password = mailboxPassword(user, env)
  if (!password) return { ok: false, error: "пароль ящика не передан странице" }
  const opened = await openImap(user, password)
  if (opened === "auth" || opened === "down") return { ok: false, error: imapFailure(opened) }
  try {
    const box = list === "sent" ? SENT_FOLDER : "INBOX"
    const selected = await imapExchange(opened, "b1", `SELECT ${box}`)
    if (imapTaggedResult(selected, "b1") !== "OK") return { ok: false, error: "сервер почты не ответил" }
    const fetched = await imapExchangeBuffer(opened, "b2", `UID FETCH ${uid} (BODY.PEEK[])`)
    if (imapTaggedResult(fetched.toString("latin1"), "b2") !== "OK") return { ok: false, error: "Письмо не найдено." }
    const raw = firstLiteral(fetched)
    if (!raw) return { ok: false, error: "Письмо не найдено." }
    await imapExchange(opened, "b3", `UID STORE ${uid} +FLAGS (\\Seen)`).catch(() => "")
    const header = raw.split(/\r?\n\r?\n/, 1)[0]?.replace(/\r\n/g, "\n").replace(/\n[ \t]+/g, " ") ?? ""
    const field = (name: string) => {
      const match = new RegExp(`^${name}:[ \\t]*(.*)$`, "im").exec(header)
      return match ? decodeMimeHeader(match[1]) : ""
    }
    return {
      ok: true,
      letter: {
        uid,
        from: field("From"),
        to: field("To"),
        subject: field("Subject"),
        date: field("Date"),
        body: letterText(raw).slice(0, 100_000),
      },
    }
  } catch {
    return { ok: false, error: "сервер почты не ответил" }
  } finally {
    opened.end("b4 LOGOUT\r\n")
    opened.destroy()
  }
}

async function moveToFolder(
  user: MailboxUser,
  uid: string,
  folder: typeof SPAM_FOLDER | typeof TRASH_FOLDER,
  missingFolder: string,
  failedMove: string,
  env: NodeJS.ProcessEnv,
  list: MailList = "inbox",
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!mailUid(uid)) return { ok: false, error: "Письмо не найдено." }
  const password = mailboxPassword(user, env)
  if (!password) return { ok: false, error: "пароль ящика не передан странице" }
  const opened = await openImap(user, password)
  if (opened === "auth" || opened === "down") return { ok: false, error: imapFailure(opened) }
  try {
    const source = list === "sent" ? SENT_FOLDER : "INBOX"
    const selected = await imapExchange(opened, "c1", `SELECT ${source}`)
    if (imapTaggedResult(selected, "c1") !== "OK") return { ok: false, error: "сервер почты не ответил" }
    let moved = await imapExchange(opened, "c2", `UID MOVE ${uid} ${folder}`)
    if (imapTaggedResult(moved, "c2") !== "OK" && /TRYCREATE/i.test(moved)) {
      const created = await imapExchange(opened, "c3", `CREATE ${folder}`)
      if (imapTaggedResult(created, "c3") !== "OK" && !/ALREADYEXISTS/i.test(created)) {
        return { ok: false, error: missingFolder }
      }
      moved = await imapExchange(opened, "c4", `UID MOVE ${uid} ${folder}`)
    }
    if (imapTaggedResult(moved, "c2") !== "OK" && imapTaggedResult(moved, "c4") !== "OK") {
      return { ok: false, error: failedMove }
    }
    return { ok: true }
  } catch {
    return { ok: false, error: "сервер почты не ответил" }
  } finally {
    opened.end("c5 LOGOUT\r\n")
    opened.destroy()
  }
}

export function moveToSpam(
  user: MailboxUser,
  uid: string,
  env: NodeJS.ProcessEnv = process.env,
  list: MailList = "inbox",
) {
  return moveToFolder(user, uid, SPAM_FOLDER, "Папка спама не создалась.", "Письмо не перенеслось в спам.", env, list)
}

export function moveToTrash(
  user: MailboxUser,
  uid: string,
  env: NodeJS.ProcessEnv = process.env,
  list: MailList = "inbox",
) {
  return moveToFolder(user, uid, TRASH_FOLDER, "Корзина не создалась.", "Письмо не удалилось.", env, list)
}

function imapLiteral(socket: tls.TLSSocket, tag: string, command: string, payload: Buffer): Promise<string> {
  return new Promise((resolve, reject) => {
    let buf = ""
    let sentPayload = false
    let closed = false
    const timer = setTimeout(() => {
      cleanup()
      reject(new Error("сервер почты не ответил"))
    }, 20_000)
    const onData = (chunk: Buffer) => {
      buf += chunk.toString("latin1")
      const step = literalStep(buf, tag)
      if (!sentPayload && step === "send") {
        sentPayload = true
        socket.pause()
        setTimeout(() => {
          if (closed) return
          socket.write(literalWire(payload), () => {
            if (!closed) socket.resume()
          })
        }, 20)
      }
      if (step === "done") {
        cleanup()
        resolve(buf)
      }
    }
    const onError = (error: Error) => {
      cleanup()
      reject(error)
    }
    const cleanup = () => {
      closed = true
      clearTimeout(timer)
      socket.off("data", onData)
      socket.off("error", onError)
    }
    socket.on("data", onData)
    socket.on("error", onError)
    socket.write(`${tag} ${command}\r\n`)
  })
}

async function fetchRawMessages(user: MailboxUser, password: string, list: MailList): Promise<string[]> {
  const opened = await openImap(user, password)
  if (opened === "auth" || opened === "down") return []
  try {
    const box = list === "sent" ? SENT_FOLDER : "INBOX"
    const selected = await imapExchange(opened, "r1", `SELECT ${imapQuote(box)}`)
    if (imapTaggedResult(selected, "r1") !== "OK") return []
    const exists = /\* (\d+) EXISTS/i.exec(selected)
    if (!exists || Number(exists[1]) === 0) return []
    const fetched = await imapExchangeBuffer(opened, "r2", "FETCH 1:* (BODY.PEEK[])", 20_000)
    if (imapTaggedResult(fetched.toString("latin1"), "r2") !== "OK") return []
    return imapRawMessages(fetched.toString("latin1"))
  } catch {
    return []
  } finally {
    opened.end("r3 LOGOUT\r\n")
    opened.destroy()
  }
}

async function appendSentCopies(user: MailboxUser, password: string, copies: string[]): Promise<void> {
  if (copies.length === 0) return
  const opened = await openImap(user, password)
  if (opened === "auth" || opened === "down") return
  try {
    let ready = false
    for (const [index, raw] of copies.entries()) {
      const payload = Buffer.from(raw, "latin1")
      const tag = `c${index}`
      const command = `APPEND ${imapQuote(SENT_FOLDER)} (\\Seen) {${payload.length}}`
      let stored = await imapLiteral(opened, tag, command, payload)
      if (imapTaggedResult(stored, tag) === "OK") continue
      if (ready) continue
      const created = await imapExchange(opened, "ccreate", `CREATE ${imapQuote(SENT_FOLDER)}`)
      ready = imapTaggedResult(created, "ccreate") === "OK" || /ALREADYEXISTS/i.test(created)
      if (!ready) return
      stored = await imapLiteral(opened, `${tag}b`, command, payload)
      void stored
    }
  } catch {
    return
  } finally {
    opened.end("c4 LOGOUT\r\n")
    opened.destroy()
  }
}

export async function rememberLocalSent(
  user: MailboxUser,
  env: NodeJS.ProcessEnv = process.env,
): Promise<void> {
  const password = mailboxPassword(user, env)
  if (!password) return
  const existing = await fetchRawMessages(user, password, "sent")
  const found = (
    await Promise.all(
      MAILBOX_USERS.map(async (other) => {
        const otherPassword = mailboxPassword(other, env)
        if (!otherPassword) return []
        return fetchRawMessages(other, otherPassword, "inbox")
      }),
    )
  ).flat()
  await appendSentCopies(user, password, sentCopiesToKeep(existing, found, user))
}

export async function saveSentCopy(draft: ComposeDraft, env: NodeJS.ProcessEnv = process.env): Promise<void> {
  const password = mailboxPassword(draft.from, env)
  if (!password) return
  const opened = await openImap(draft.from, password)
  if (opened === "auth" || opened === "down") return
  const raw = Buffer.from(
    sentRfc822(
      mailboxAddress(draft.from),
      draft.to,
      draft.subject,
      draft.body,
      new Date(),
      { cc: draft.cc, bcc: draft.bcc },
      draft.attachments ?? [],
    ),
    "utf8",
  )
  try {
    let stored = await imapLiteral(opened, "s1", `APPEND ${imapQuote(SENT_FOLDER)} (\\Seen) {${raw.length}}`, raw)
    if (imapTaggedResult(stored, "s1") === "OK") return
    const created = await imapExchange(opened, "s2", `CREATE ${imapQuote(SENT_FOLDER)}`)
    if (imapTaggedResult(created, "s2") !== "OK" && !/ALREADYEXISTS/i.test(created)) return
    stored = await imapLiteral(opened, "s3", `APPEND ${imapQuote(SENT_FOLDER)} (\\Seen) {${raw.length}}`, raw)
    void stored
  } catch {
    return
  } finally {
    opened.end("s4 LOGOUT\r\n")
    opened.destroy()
  }
}
