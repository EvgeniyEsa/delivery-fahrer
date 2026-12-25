export type DashboardChartOrder = {
  id: string
  shopifyOrderId?: string
  deliveryDate: string | null
  status: "pending" | "in_transit" | "delivered"
}

export type DashboardChartDay = {
  day: string
  label: string
  count: number
  pending: number
  inTransit: number
  delivered: number
}

export function dashboardMonthDays(today: string) {
  const year = Number(today.slice(0, 4))
  const month = Number(today.slice(5, 7))
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return Array.from({ length: last }, (_, index) => {
    const day = `${today.slice(0, 7)}-${String(index + 1).padStart(2, "0")}`
    return { day, label: String(index + 1) }
  })
}

export function dashboardOrderChart(
  orders: DashboardChartOrder[],
  today: string,
  cancelledIds: string[] = [],
  cancelledShopifyIds: string[] = [],
) {
  const cancelled = new Set(cancelledIds)
  const cancelledShopify = new Set(cancelledShopifyIds)
  const days = dashboardMonthDays(today).map((item) => ({
    ...item,
    count: 0,
    pending: 0,
    inTransit: 0,
    delivered: 0,
  }))
  const byDay = new Map(days.map((item) => [item.day, item]))
  let undated = 0

  for (const order of orders) {
    if (cancelled.has(order.id) || (order.shopifyOrderId && cancelledShopify.has(order.shopifyOrderId))) continue
    const day = order.deliveryDate && byDay.get(order.deliveryDate)
    if (!day) {
      if (!order.deliveryDate || order.deliveryDate.slice(0, 7) !== today.slice(0, 7)) continue
      undated += 1
      continue
    }
    day.count += 1
    if (order.status === "delivered") day.delivered += 1
    else if (order.status === "in_transit") day.inTransit += 1
    else day.pending += 1
  }

  return {
    month: today.slice(0, 7),
    days,
    total: days.reduce((sum, day) => sum + day.count, 0),
    undated,
    max: Math.max(1, ...days.map((day) => day.count)),
  }
}
