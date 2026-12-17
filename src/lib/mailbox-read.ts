import { Resolver } from "node:dns/promises"
import tls from "node:tls"

import { Client } from "ssh2"

import {
  buildMailView,
  hideSecret,
  imapQuote,
  imapTaggedResult,
  MAILBOX_USERS,
  mailboxAddress,
  mailboxDir,
  mailboxPassword,
  parseImapUnseen,
  parseSnapshot,
  type MailboxUser,
  type MailView,
} from "./mailbox.ts"

const HOST = "95.111.236.145"
const IMAP_HOST = "vmd216914.contaboserver.net"
const IMAP_PORT = 993
const HOST_KEYS = new Set([
  "AAAAC3NzaC1lZDI1NTE5AAAAIK92CujNOC0HRQ6dVqWCMABuJ5vlB9wMmji8M92ReyQ7",
  "AAAAB3NzaC1yc2EAAAADAQABAAABgQDte55d3Z4GYIVF5YgQnF8v7uV36VnIfHz9SIFaASX/u+BjlXaaQD8+xK5OZDJbiHfrUn9Xm3BL+N47QxYp0G0VYf8jj/ETPlTdmDXtnuwEpo5DaIwkFJc8ZAyBMnH8LzUSlp1xB9OmXIGZirlkexCB+tz7MqhR82fta6PN5gXUdMpGplLDa7w8w5C91zY5lUnMP3rk1GhhIRPFWqZ/iLkUzxgdp9JrWhsVct7Hbk90BNoe3oYAUIo1GgHZXx26Bav5tmtLGMnIXhnwx5UgJ0pOI9He/6m7AIV2vUxRcMpPI3MR9BjcKv58vXi1X53vA5A9k9utZdka52k7OanPy3skScwEuNx4ceAVtm3lqfSUohB5EosA+47bG1sh54FM+2OGjgJCPEY4OFqSLuKRTYb9ImZKN6xahHdbRVe+c7zINd9X2slsdDekJ4WI+yWThXCORyJys4Y+07NNBN1k26Yt1vYv2ec+Ddr7Tm7Nmh4ugt/mM9g9Owof2Zt35gBo2Qs=",
  "AAAAE2VjZHNhLXNoYTItbmlzdHAyNTYAAAAIbmlzdHAyNTYAAABBBLJCEsbBfLaSsa/yanNq0xjG2lC+P1iza0b9kvoDsO5z2caUGcXMfOmoKG4mvP8TiNV2MHsdmznC9P6AAP467R4=",
])

const REMOTE = `
import json, time
from pathlib import Path
from email import message_from_bytes
from email.header import decode_header, make_header

def dec(value):
    if not value:
        return ""
    try:
        return str(make_header(decode_header(value)))
    except Exception:
        return value

base = Path("__MAILDIR__")
now = time.time()
files = []
folders = {}
for folder in ("new", "cur", "tmp"):
    directory = base / folder
    folders[folder] = directory.is_dir()
    if not directory.is_dir():
        continue
    for path in directory.iterdir():
        if not path.is_file():
            continue
        info = path.stat()
        age = int((now - info.st_mtime) // 60)
        item = {
            "folder": folder,
            "ageMinutes": age,
            "bytes": info.st_size,
            "from": "",
            "subject": "",
            "date": "",
            "readable": False,
        }
        if folder != "tmp":
            try:
                raw = path.read_bytes().split(b"\\n\\n", 1)[0][:30000]
                msg = message_from_bytes(raw + b"\\n\\n")
                item["from"] = dec(msg.get("From"))
                item["subject"] = dec(msg.get("Subject"))
                item["date"] = msg.get("Date") or ""
                item["readable"] = True
            except Exception:
                item["readable"] = False
        files.append(item)
print(json.dumps({"folders": folders, "files": files}, ensure_ascii=False))
`

function remoteCommand(user: MailboxUser): string {
  const script = REMOTE.replace("__MAILDIR__", mailboxDir(user))
  const encoded = Buffer.from(script, "utf8").toString("base64")
  return `python3 -c "import base64; exec(base64.b64decode('${encoded}'))"`
}

function sshError(message: string): string {
  if (/authentication methods failed/i.test(message)) return "пароль ящика не подошёл"
  if (/timed out|handshake/i.test(message)) return "сервер почты не ответил"
  if (/host key|verification failed/i.test(message)) return "ключ сервера не совпал"
  const line = message.trim().split("\n").at(-1) || "вход не удался"
  return line
}

function execRemote(user: MailboxUser, password: string, command: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const client = new Client()
    let settled = false
    const finish = (error?: Error, stdout?: string) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      client.end()
      if (error) reject(error)
      else resolve(stdout ?? "")
    }
    const timer = setTimeout(() => finish(new Error("сервер почты не ответил")), 20000)
    client
      .on("ready", () => {
        client.exec(command, (error, stream) => {
          if (error) {
            finish(error)
            return
          }
          const out: Buffer[] = []
          const err: Buffer[] = []
          stream.on("data", (chunk: Buffer) => out.push(chunk))
          stream.stderr.on("data", (chunk: Buffer) => err.push(chunk))
          stream.on("close", (code: number | null) => {
            if (code !== 0) {
              const detail = Buffer.concat(err).toString("utf8").trim() || "вход не удался"
              finish(new Error(detail))
              return
            }
            finish(undefined, Buffer.concat(out).toString("utf8"))
          })
        })
      })
      .on("error", (error) => finish(error))
      .connect({
        host: HOST,
        port: 22,
        username: user,
        password,
        readyTimeout: 15000,
        hostVerifier(key: Buffer) {
          return HOST_KEYS.has(key.toString("base64"))
        },
      })
  })
}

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
  try {
    const stdout = await execRemote(user, password, remoteCommand(user))
    const snapshot = parseSnapshot(stdout)
    if (!snapshot) {
      return buildMailView({
        checkedAt,
        sshOk: false,
        sshError: "ответ ящика не разобрался",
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
  } catch (caught) {
    const message = caught instanceof Error ? caught.message : "вход не удался"
    return buildMailView({
      checkedAt,
      sshOk: false,
      sshError: sshError(hideSecret(message, password)),
      mx: dns.mx,
      addresses: dns.addresses,
      snapshot: null,
      mailbox,
      maildir,
    })
  }
}
