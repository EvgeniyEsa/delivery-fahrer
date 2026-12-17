import { readStoredText, writeDataText } from "@/lib/stored-json"

const FILE = "mapbox-usage.json"
const FREE_LIMIT = 100_000
const MARKS = [80_000, 95_000, 100_000]

type Usage = {
  month: string
  requests: number
  alerted: number[]
}

let tail: Promise<void> = Promise.resolve()

export function mapboxWarning(requests: number) {
  if (requests < MARKS[0]) return ""
  const count = formatCount(requests)
  if (requests >= FREE_LIMIT) {
    return `Mapbox: бесплатные ${formatCount(FREE_LIMIT)} запросов маршрута в этом месяце израсходованы (сейчас ${count}). Пока в кабинете Mapbox не привязана карта, построение дороги может остановиться.`
  }
  return `Mapbox: в этом месяце ${count} запросов маршрута из ${formatCount(FREE_LIMIT)} бесплатных. Осталось ${formatCount(FREE_LIMIT - requests)}. Когда лимит кончится, построение дороги может остановиться, пока в кабинете Mapbox не привязана карта.`
}

export async function readMapboxUsage() {
  const usage = await readUsage()
  const requests = usage?.month === usageMonth() ? usage.requests : 0
  return { requests, warning: mapboxWarning(requests) }
}

export function noteMapboxDirections() {
  const job = tail.then(recordDirections, recordDirections)
  tail = job.then(
    () => undefined,
    () => undefined,
  )
}

async function recordDirections() {
  const month = usageMonth()
  const current = await readUsage()
  const usage: Usage =
    current?.month === month ? current : { month, requests: 0, alerted: [] }
  usage.requests += 1
  const marks = MARKS.filter((mark) => usage.requests >= mark && !usage.alerted.includes(mark))
  if (!(await writeDataText(FILE, JSON.stringify(usage)))) return
  if (marks.length === 0) return
  const sent: number[] = []
  for (const mark of marks) {
    if (await notifyUsage(usage.requests, mark)) sent.push(mark)
  }
  if (sent.length === 0) return
  usage.alerted = [...usage.alerted, ...sent]
  await writeDataText(FILE, JSON.stringify(usage))
}

async function readUsage(): Promise<Usage | null> {
  try {
    const text = await readStoredText(FILE)
    if (!text) return null
    const parsed = JSON.parse(text) as Partial<Usage>
    if (!parsed.month || typeof parsed.requests !== "number") return null
    return {
      month: parsed.month,
      requests: parsed.requests,
      alerted: Array.isArray(parsed.alerted) ? parsed.alerted.filter((mark) => typeof mark === "number") : [],
    }
  } catch {
    return null
  }
}

async function notifyUsage(requests: number, mark: number) {
  const url = process.env.SLACK_WEBHOOK_URL?.trim()
  if (!url) return false
  const text =
    mark >= FREE_LIMIT
      ? `Mapbox: бесплатные ${formatCount(FREE_LIMIT)} запросов маршрута в этом месяце израсходованы (${formatCount(requests)}). Пока в кабинете Mapbox не привязана карта, построение дороги может остановиться.`
      : `Mapbox: в этом месяце ${formatCount(requests)} запросов маршрута из ${formatCount(FREE_LIMIT)} бесплатных. Осталось ${formatCount(FREE_LIMIT - requests)}.`
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
      cache: "no-store",
    })
    return response.ok
  } catch {
    return false
  }
}

function usageMonth() {
  return new Date().toISOString().slice(0, 7)
}

function formatCount(value: number) {
  return new Intl.NumberFormat("ru-RU").format(value)
}
