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

export function formatAmazonSalesTotal(orders: { status: string; amount: string | null; currency: string }[]) {
  let cents = 0
  let counted = 0
  for (const order of orders) {
    if (order.status === "Canceled" || order.status === "Cancelled") continue
    if (!order.amount) continue
    const amount = Number(order.amount)
    if (!Number.isFinite(amount)) continue
    cents += Math.round(amount * 100)
    counted += 1
  }
  if (counted === 0) return ""
  return new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" }).format(cents / 100)
}

export function formatAmazonOrderItems(items: { title: string; quantity: number }[] | undefined) {
  if (!items || items.length === 0) return ""
  return items.map((item) => `${item.title} × ${item.quantity}`).join(", ")
}
