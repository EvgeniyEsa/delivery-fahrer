/** Move the chosen stops together, keeping their current order. `toId` null puts them at the end. */
export function moveGroup(ids: string[], moving: string[], toId: string | null) {
  const known = new Set(ids)
  const chosen = new Set(moving.filter((id) => known.has(id)))
  if (chosen.size === 0) return ids
  if (toId != null && chosen.has(toId)) return ids
  const block = ids.filter((id) => chosen.has(id))
  const rest = ids.filter((id) => !chosen.has(id))
  if (toId == null) {
    const tail = ids.slice(ids.length - block.length)
    if (tail.length === block.length && tail.every((id, index) => id === block[index])) return ids
    return [...rest, ...block]
  }
  const index = rest.indexOf(toId)
  if (index < 0) return ids
  return [...rest.slice(0, index), ...block, ...rest.slice(index)]
}

export function groupDragIds(picked: string[], draggedId: string) {
  return picked.includes(draggedId) ? picked : [draggedId]
}
