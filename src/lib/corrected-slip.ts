export function slipCorrectedToZero(
  versions: Array<{ lines: Array<{ name: string; quantity: number }> }>,
) {
  const current = versions.at(-1)?.lines ?? []
  if (current.some((line) => line.quantity > 0)) return false
  return versions.some((version) => version.lines.some((line) => line.quantity > 0))
}

export function zeroedSlipLines(
  versions: Array<{ lines: Array<{ name: string; quantity: number }> }>,
) {
  if (!slipCorrectedToZero(versions)) return []
  const names: string[] = []
  const seen = new Set<string>()
  for (const version of versions) {
    for (const line of version.lines) {
      const name = line.name.trim()
      if (!name || line.quantity <= 0 || seen.has(name)) continue
      seen.add(name)
      names.push(name)
    }
  }
  return names.map((name) => ({ name, quantity: 0 }))
}
