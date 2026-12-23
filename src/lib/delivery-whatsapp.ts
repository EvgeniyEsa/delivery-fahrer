import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"

import { listDeliveryTimes } from "@/lib/delivery-log"
import { listDriverStops, type DriverStop } from "@/lib/driver-stops"
import { readStoredText, writeDataText } from "@/lib/stored-json"
import { sendWhatsAppTemplate, whatsappReady } from "@/lib/whatsapp"
import { localDataDir, localDataPath } from "./local-data-dir.ts"

const FILE = localDataPath("whatsapp-sent.json")
const OBJECT = "whatsapp-sent.json"

const DONE_TEMPLATE = () => process.env.WHATSAPP_TEMPLATE_DONE?.trim() || "broetli_angekommen"

let queue: Promise<void> = Promise.resolve()

export function notifyDeliveredOnDeparture(day: string, nextStopId: string) {
  const run = queue.then(() => notifyNow(day, nextStopId))
  queue = run.then(
    () => undefined,
    () => undefined,
  )
  return run
}

async function notifyNow(day: string, nextStopId: string) {
  if (!whatsappReady()) return
  const date = /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : dayFromStop(nextStopId)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !nextStopId.trim()) return
  const stops = (await listDriverStops(date)).filter((stop) => !stop.id.startsWith("self:"))
  const index = stops.findIndex((stop) => stop.id === nextStopId)
  if (index <= 0) return
  let delivered: DriverStop | undefined
  for (let cursor = index - 1; cursor >= 0; cursor -= 1) {
    const stop = stops[cursor]
    if (!stop || !isCustomer(stop)) continue
    delivered = stop
    break
  }
  if (!delivered) return
  const deliveredAt = delivered.deliveredAt || (await confirmedAt(delivered.id))
  if (!deliveredAt) return
  await sendOnce(date, delivered, "done", DONE_TEMPLATE())
}

async function confirmedAt(stopId: string) {
  if ((await listDeliveryTimes()).has(stopId)) return "saved"
  await new Promise((resolve) => setTimeout(resolve, 1500))
  return (await listDeliveryTimes()).has(stopId) ? "saved" : ""
}

async function sendOnce(day: string, stop: DriverStop, kind: "next" | "done", template: string) {
  const phone = stop.phone.trim()
  const name = stop.customer.trim()
  if (!phone || !name) return
  const key = `${day}|${stop.id}|${kind}`
  const sent = await readSent()
  if (sent.has(key)) return
  const result = await sendWhatsAppTemplate(phone, template, [name])
  if (!result.ok) {
    console.error("[whatsapp]", result.error)
    return
  }
  sent.add(key)
  await writeSent(sent)
}

function isCustomer(stop: DriverStop) {
  return !stop.id.startsWith("pick:") && !stop.id.startsWith("self:") && !stop.id.startsWith("taras:")
}

function dayFromStop(stopId: string) {
  return /(\d{4}-\d{2}-\d{2})$/.exec(stopId)?.[1] ?? ""
}

async function readSent() {
  const remote = await readStoredText(OBJECT)
  if (remote && remote.trim()) {
    try {
      return parseSent(JSON.parse(remote))
    } catch {
      // The stored file is unreadable. Fall through to the local copy.
    }
  }
  try {
    return parseSent(JSON.parse(await readFile(FILE, "utf8")))
  } catch {
    return new Set<string>()
  }
}

async function writeSent(sent: Set<string>) {
  const body = `${JSON.stringify({ ids: [...sent].sort() }, null, 2)}\n`
  const remoteOk = await writeDataText(OBJECT, body)
  if (!remoteOk) return false
  try {
    await mkdir(path.dirname(FILE), { recursive: true })
    await writeFile(FILE, body)
  } catch {
    // The phone reads the remote file. A local copy is only a fallback.
  }
  return true
}

function parseSent(value: unknown) {
  const ids = value && typeof value === "object" && !Array.isArray(value)
    ? (value as { ids?: unknown }).ids
    : []
  if (!Array.isArray(ids)) return new Set<string>()
  return new Set(ids.flatMap((id) => (typeof id === "string" && id.trim() ? [id.trim()] : [])))
}
