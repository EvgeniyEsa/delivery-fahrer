export const AMAZON_ORDERS_REFRESH_MS = 60_000
export const AMAZON_ORDERS_CACHE_NOTE = "Данные из кеша. Amazon ограничил частоту запросов."

const STATUS_LABELS: Record<string, string> = {
  Pending: "ожидает",
  Unshipped: "не отправлен",
  PartiallyShipped: "частично отправлен",
  Shipped: "отправлен",
  Canceled: "отменён",
  Cancelled: "отменён",
  Unfulfillable: "не может быть выполнен",
  InvoiceUnconfirmed: "счёт не подтверждён",
  PendingAvailability: "ожидает наличия",
}

export function formatAmazonOrderDate(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim())
  if (!match) return value
  return `${match[3]}.${match[2]}.${match[1]}`
}

export function amazonOrderStatusLabel(status: string) {
  return STATUS_LABELS[status] ?? status
}

export function sortAmazonOrdersNewestFirst<T extends { date: string }>(orders: T[]) {
  return [...orders].sort((left, right) => {
    if (!left.date && !right.date) return 0
    if (!left.date) return 1
    if (!right.date) return -1
    return right.date.localeCompare(left.date)
  })
}

export function amazonOrdersTotal(orders: { status: string; amount: string | null; currency: string }[]) {
  let cents = 0
  for (const order of orders) {
    if (order.status === "Canceled" || order.status === "Cancelled") continue
    if (!order.amount) continue
    const amount = Number(order.amount)
    if (!Number.isFinite(amount)) continue
    cents += Math.round(amount * 100)
  }
  return cents / 100
}

export function formatAmazonSalesTotal(orders: { status: string; amount: string | null; currency: string }[]) {
  const total = amazonOrdersTotal(orders)
  if (total === 0) return ""
  return new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" }).format(total)
}

export function formatAmazonOrderItems(items: { title: string; quantity: number }[] | undefined) {
  if (!items || items.length === 0) return ""
  return items.map((item) => `${item.title} × ${item.quantity}`).join(", ")
}

export function amazonOrderMonth(date: string) {
  const match = /^(\d{4}-\d{2})/.exec(date.trim())
  return match?.[1] ?? ""
}

export function amazonOrderMonthLabel(month: string) {
  const [year, index] = month.split("-").map(Number)
  if (!year || !index) return "Без даты"
  const label = new Intl.DateTimeFormat("ru-RU", { month: "long", timeZone: "UTC" }).format(
    new Date(Date.UTC(year, index - 1, 1)),
  )
  return `${label.charAt(0).toUpperCase()}${label.slice(1)} ${year}`
}

export function amazonOrderMonthGroups<T extends { date: string }>(orders: T[]) {
  const sorted = sortAmazonOrdersNewestFirst(orders)
  const months = [...new Set(sorted.map((order) => amazonOrderMonth(order.date)).filter(Boolean))].sort((left, right) =>
    right.localeCompare(left),
  )
  const groups = months.map((month) => ({
    month,
    orders: sorted.filter((order) => amazonOrderMonth(order.date) === month),
  }))
  const undated = sorted.filter((order) => !amazonOrderMonth(order.date))
  if (undated.length > 0) groups.push({ month: "", orders: undated })
  return groups
}

export function amazonOrderMonthProducts(
  orders: { orderId: string; status: string }[],
  items: Record<string, { title: string; quantity: number }[]>,
) {
  const counts = new Map<string, number>()
  for (const order of orders) {
    if (order.status === "Canceled" || order.status === "Cancelled") continue
    for (const item of items[order.orderId] ?? []) {
      const title = item.title.trim()
      if (!title || !Number.isFinite(item.quantity) || item.quantity <= 0) continue
      counts.set(title, (counts.get(title) ?? 0) + item.quantity)
    }
  }
  return [...counts.entries()]
    .map(([title, quantity]) => ({ title, quantity }))
    .sort((left, right) => right.quantity - left.quantity || left.title.localeCompare(right.title, "de"))
}
