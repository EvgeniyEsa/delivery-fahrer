export function routeDayCounts(
  orders: Array<{ id: string; deliveryDate: string | null; source?: string }>,
  postal: Set<string>,
) {
  const counts = new Map<string, number>()
  for (const order of orders) {
    if (order.source === "pickup" || postal.has(order.id)) continue
    const key = order.deliveryDate ?? ""
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return [...counts.entries()].sort(([left], [right]) => {
    if (!left) return 1
    if (!right) return -1
    return left.localeCompare(right)
  })
}

export function chosenRouteDay(days: string[], requested: string, today: string) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(requested) && days.includes(requested)) return requested
  return days.find((date) => date >= today) ?? days[0] ?? ""
}

export function ordersOnRouteDay<T extends { deliveryDate: string | null }>(orders: T[], day: string) {
  return orders.filter((order) => (order.deliveryDate ?? "") === day)
}
