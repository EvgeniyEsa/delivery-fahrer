export function pauseGuideDays(cells: Array<string | null>, min: string, max: string) {
  const open = cells.filter((day): day is string => {
    if (!day) return false
    return day >= min && day <= max
  })
  if (open.length < 2) return []
  return [open[0], open[open.length - 1]]
}
