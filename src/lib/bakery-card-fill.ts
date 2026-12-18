export const BAKERY_FILL = {
  Heidbüchel: "#fff3c4",
  Moss: "#dff3d8",
  Kockartz: "#e8c9a4",
} as const

const ORDER = ["Heidbüchel", "Moss", "Kockartz"] as const

export function bakeryCardFill(bakeries: readonly string[]) {
  const chosen = ORDER.filter((bakery) => bakeries.includes(bakery))
  if (chosen.length < 2) return ""
  const slice = 100 / chosen.length
  const parts = chosen.map((bakery, index) => {
    const start = trimPercent(index * slice)
    const end = trimPercent((index + 1) * slice)
    return `${BAKERY_FILL[bakery]} ${start}% ${end}%`
  })
  return `linear-gradient(to right, ${parts.join(", ")})`
}

export function closedBakeryCardFill(bakeries: readonly string[], closed: boolean) {
  return closed ? bakeryCardFill(bakeries) : ""
}

export function routeCardLateFill(
  lines: ReadonlyArray<{ name?: string; addition?: boolean }> | undefined,
  closed: boolean,
  rest = "var(--card)",
) {
  if (!closed || !lines) return ""
  const goods = lines.filter((line) => line.name !== "Trinkgeld")
  const late = goods.filter((line) => line.addition).length
  if (late === 0 || goods.length === 0) return ""
  if (late === goods.length) return "#fbbf24"
  return `linear-gradient(to right, ${rest} 50%, #fbbf24 50%)`
}

function trimPercent(value: number) {
  return Number(value.toFixed(3)).toString()
}
