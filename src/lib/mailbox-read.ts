import { Resolver } from "node:dns/promises"
import tls from "node:tls"

import {
  buildMailView,
  hideSecret,
  imapQuote,
  imapTaggedResult,
  MAILBOX_USERS,
  mailboxAddress,
  mailboxDir,
  mailboxPassword,
  parseImapFetch,
  parseImapUnseen,
  type MailboxUser,
  type MailSnapshot,
  type MailView,
} from "./mailbox.ts"

const IMAP_HOST = "vmd216914.contaboserver.net"
const IMAP_PORT = 993

async function lookupMx(): Promise<{ mx: string[]; addresses: string[] }> {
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
    return { mx, addresses }
  } catch {
    return { mx: [], addresses: [] }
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

async function imapSnapshot(user: MailboxUser, password: string): Promise<MailSnapshot | "auth" | "down"> {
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
    const selected = await imapExchange(socket, "a2", "SELECT INBOX")
    if (imapTaggedResult(selected, "a2") !== "OK") return "down"
    const exists = /\* (\d+) EXISTS/i.exec(selected)
    const count = exists ? Number(exists[1]) : 0
    if (count === 0) return { folders: READY_FOLDERS, files: [] }
    const fetched = await imapExchange(
      socket,
      "a3",
      "FETCH 1:* (FLAGS INTERNALDATE RFC822.SIZE BODY.PEEK[HEADER.FIELDS (FROM SUBJECT DATE)])",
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

export async function loadMailbox(user: MailboxUser = "rechnungen", env: NodeJS.ProcessEnv = process.env): Promise<MailView> {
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
  const snapshot = await imapSnapshot(user, password)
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
