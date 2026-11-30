export type ClosureDay = {
  key: string
  closed: string[]
}

export function closureKind(
  isoDate: string,
  days: ClosureDay[],
  blocked: string[],
  bakery = "",
): "full" | "partial" | "" {
  if (blocked.includes(isoDate)) return "full"
  const closed = days.find((day) => day.key === isoDate.slice(5))?.closed ?? []
  if (bakery) return closed.includes(bakery) ? "full" : ""
  if (closed.length === 0) return ""
  return closed.length >= 3 ? "full" : "partial"
}

export function closureDayClass(kind: "full" | "partial" | "", selected: boolean) {
  const marked =
    kind === "full" ? "font-medium text-red-700 line-through" : kind === "partial" ? "font-medium text-red-700" : ""
  const state = selected
    ? kind
      ? "bg-red-100 ring-2 ring-red-700"
      : "bg-primary text-primary-foreground hover:bg-primary"
    : kind
      ? ""
      : "hover:bg-muted"
  return `h-8 rounded-md text-sm ${marked} ${state}`
}
