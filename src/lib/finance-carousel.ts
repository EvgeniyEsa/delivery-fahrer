export function carouselIndex(current: number, length: number, step: number) {
  if (length <= 0) return 0
  return (current + step + length * 4) % length
}

export function carouselRows<T>(items: readonly T[], size = 3) {
  const rows: T[][] = []
  for (let index = 0; index < items.length; index += size) rows.push(items.slice(index, index + size))
  return rows
}
