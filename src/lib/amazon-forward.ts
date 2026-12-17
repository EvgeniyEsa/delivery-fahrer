import tls from "node:tls"

import { sendTextMail } from "./mail.ts"
import {
  decodeMimeHeader,
  hideSecret,
  imapQuote,
  imapTaggedResult,
  letterText,
  mailboxAddress,
  mailboxPassword,
} from "./mailbox.ts"

export const AMAZON_FORWARD_USER = "tarasbulba" as const
export const AMAZON_FORWARD_TO = "tarasbulbade@gmail.com"
export const AMAZON_FORWARDED_FLAG = "AmazonForwarded"
export const AMAZON_FORWARD_MS = 60_000

const IMAP_HOST = "vmd216914.contaboserver.net"
const IMAP_PORT = 993

export function isAmazonSender(from: string): boolean {
  const address = (from.match(/<([^>]+)>/)?.[1] ?? from).trim().toLowerCase()
  const domain = address.split("@")[1]?.split(/[\s>,]/)[0] ?? ""
  if (!domain || domain.includes("..")) return false
  if (domain === "amazonses.com" || domain.endsWith(".amazonses.com")) return true
  const labels = domain.split(".")
  for (let size = 2; size <= 3 && size <= labels.length; size += 1) {
    if (labels.slice(-size).join(".").startsWith("amazon.")) return true
  }
  return false
}

export function hasForwardedFlag(flags: string): boolean {
  return flags.split(/[\s()]+/).some((flag) => flag.toLowerCase() === AMAZON_FORWARDED_FLAG.toLowerCase())
}

function headerField(raw: string, name: string): string {
  const unfolded = raw.replace(/\r\n/g, "\n").replace(/\n[ \t]+/g, " ")
  const match = new RegExp(`^${name}:[ \\t]*(.*)$`, "im").exec(unfolded)
  return match ? decodeMimeHeader(match[1]) : ""
}

export function pendingAmazonUids(transcript: string): string[] {
  const text = transcript.replace(/\r\n/g, "\n")
  const uids: string[] = []
  let cursor = 0
  while (cursor < text.length) {
    const mark = text.indexOf(" FETCH (", cursor)
    if (mark < 0) break
    const literal = /\{(\d+)\}\n/.exec(text.slice(mark))
    if (!literal || literal.index == null) {
      cursor = mark + 8
      continue
    }
    const size = Number(literal[1])
    const headerStart = mark + literal.index + literal[0].length
    const header = text.slice(headerStart, headerStart + size)
    const meta = text.slice(mark, mark + literal.index)
    const nextItem = text.indexOf("\n* ", headerStart + size)
    const nextTag = text.indexOf("\na", headerStart + size)
    const ends = [nextItem, nextTag].filter((index) => index >= 0)
    const tailEnd = ends.length > 0 ? Math.min(...ends) : Math.min(text.length, headerStart + size + 200)
    const around = `${meta} ${text.slice(headerStart + size, tailEnd)}`
    const uid = /\bUID (\d+)/.exec(around)?.[1] ?? ""
    const flags = /FLAGS \(([^)]*)\)/i.exec(around)?.[1] ?? ""
    if (uid && isAmazonSender(headerField(header, "From")) && !hasForwardedFlag(flags)) uids.push(uid)
    cursor = headerStart + size
  }
  return uids
}

export function amazonForwardLetter(raw: string): { subject: string; text: string } | null {
  const normalized = raw.replace(/\r\n/g, "\n")
  const splitAt = normalized.indexOf("\n\n")
  const header = splitAt < 0 ? normalized : normalized.slice(0, splitAt)
  const from = headerField(header, "From")
  if (!isAmazonSender(from)) return null
  const subject = headerField(header, "Subject").trim() || "Amazon"
  const date = headerField(header, "Date")
  const lines = [
    `Копия письма Amazon из ${mailboxAddress(AMAZON_FORWARD_USER)}.`,
    `От: ${from}`,
  ]
  if (date) lines.push(`Дата: ${date}`)
  lines.push("", letterText(raw).slice(0, 100_000))
  return { subject, text: lines.join("\n") }
}

function imapExchange(socket: tls.TLSSocket, tag: string, command: string, timeoutMs = 8000): Promise<string> {
  return new Promise((resolve, reject) => {
    let buf = ""
    const timer = setTimeout(() => {
      cleanup()
      reject(new Error("сервер почты не ответил"))
    }, timeoutMs)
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

function imapExchangeBuffer(socket: tls.TLSSocket, tag: string, command: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    const timer = setTimeout(() => {
      cleanup()
      reject(new Error("сервер почты не ответил"))
    }, 20_000)
    const onData = (chunk: Buffer) => {
      chunks.push(chunk)
      const joined = Buffer.concat(chunks)
      if (imapTaggedResult(joined.toString("latin1"), tag)) {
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

async function openMailbox(password: string): Promise<tls.TLSSocket | "auth" | "down"> {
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
    const login = await imapExchange(socket, "a1", `LOGIN ${imapQuote(AMAZON_FORWARD_USER)} ${imapQuote(password)}`)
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

let missingPasswordLogged = false

export async function forwardAmazonMail(env: NodeJS.ProcessEnv = process.env): Promise<void> {
  const password = mailboxPassword(AMAZON_FORWARD_USER, env)
  if (!password) {
    if (!missingPasswordLogged) {
      missingPasswordLogged = true
      console.error("[amazon forward] пароль ящика tarasbulba не задан")
    }
    return
  }
  const opened = await openMailbox(password)
  if (opened === "auth" || opened === "down") {
    console.error("[amazon forward]", opened === "auth" ? "пароль ящика не подошёл" : "сервер почты не ответил")
    return
  }
  try {
    const selected = await imapExchange(opened, "b1", "SELECT INBOX")
    if (imapTaggedResult(selected, "b1") !== "OK") return
    const exists = /\* (\d+) EXISTS/i.exec(selected)
    if (!exists || Number(exists[1]) === 0) return
    const listed = await imapExchange(
      opened,
      "b2",
      "FETCH 1:* (UID FLAGS BODY.PEEK[HEADER.FIELDS (FROM SUBJECT DATE)])",
      20_000,
    )
    if (imapTaggedResult(listed, "b2") !== "OK") return
    const fromAddress = mailboxAddress(AMAZON_FORWARD_USER)
    for (const uid of pendingAmazonUids(listed)) {
      const fetched = await imapExchangeBuffer(opened, "b3", `UID FETCH ${uid} (BODY.PEEK[])`)
      if (imapTaggedResult(fetched.toString("latin1"), "b3") !== "OK") continue
      const letter = amazonForwardLetter(firstLiteral(fetched))
      if (!letter) continue
      const sent = await sendTextMail(AMAZON_FORWARD_TO, letter.subject, letter.text, undefined, fromAddress)
      if (!sent.ok) {
        console.error("[amazon forward]", hideSecret(sent.error, password))
        continue
      }
      const stored = await imapExchange(opened, "b4", `UID STORE ${uid} +FLAGS (${AMAZON_FORWARDED_FLAG})`)
      if (imapTaggedResult(stored, "b4") !== "OK") {
        console.error("[amazon forward] копия ушла, отметка на письме не сохранилась", uid)
      }
    }
  } finally {
    opened.end("b5 LOGOUT\r\n")
    opened.destroy()
  }
}

export function startAmazonForward() {
  const state = globalThis as { amazonForward?: boolean }
  if (state.amazonForward) return
  state.amazonForward = true
  let ticking = false
  const tick = () => {
    if (ticking) return
    ticking = true
    void forwardAmazonMail()
      .catch((error) => {
        console.error("[amazon forward]", error instanceof Error ? error.message : "failed")
      })
      .finally(() => {
        ticking = false
      })
  }
  setInterval(tick, AMAZON_FORWARD_MS)
  tick()
}
