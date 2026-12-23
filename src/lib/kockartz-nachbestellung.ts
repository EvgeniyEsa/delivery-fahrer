export type TourStop = {
  id: string
  deliveredAt: string | null
  canComplete?: boolean
  status?: string
}

export type NachMailLine = {
  name: string
  article: string
  quantity: number
  addition?: boolean
}

export function tourFullyDelivered(stops: TourStop[]) {
  const customers = stops.filter((stop) => !stop.id.startsWith("pick:") && stop.id !== "home")
  if (customers.length === 0) return false
  return customers.every(
    (stop) => Boolean(stop.deliveredAt) || (stop.canComplete === true && stop.status === "delivered"),
  )
}

export function kockartzNachbestellungLines(items: NachMailLine[]) {
  return items.flatMap((item) => {
    if (!item.addition || item.quantity <= 0 || item.name === "Trinkgeld") return []
    return [{ name: item.name, article: item.article, quantity: item.quantity }]
  })
}

export function kockartzNachbestellungReady(input: {
  tourClosed: boolean
  hasPhoto: boolean
  lineCount: number
  alreadySent: boolean
}) {
  if (input.alreadySent) return false
  if (!input.tourClosed) return false
  if (!input.hasPhoto) return false
  return input.lineCount > 0
}

export function kockartzNotePath(day: string, src: string) {
  try {
    const path = new URL(src, "https://order.broetli.com").searchParams.get("path") ?? ""
    return path.startsWith(`${day}/kockartz/`) && path.endsWith(".jpg") ? path : ""
  } catch {
    return ""
  }
}
