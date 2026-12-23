export function deliveredOrdersMissingFromRoute<T extends { id: string; deliveryDate: string | null }>(
  delivered: T[],
  shownIds: Set<string>,
  hiddenIds: Set<string>,
) {
  return delivered.filter(
    (order) => Boolean(order.deliveryDate) && !shownIds.has(order.id) && !hiddenIds.has(order.id),
  )
}
