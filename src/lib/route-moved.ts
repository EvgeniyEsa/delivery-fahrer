export function pinnedAfterSave() {
  return [] as string[]
}

export function pinnedAfterDrop(moved: string[], stopId: string) {
  return moved.filter((id) => id !== stopId)
}
