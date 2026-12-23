export function b2cCabinetIds(
  subscribers: Array<{
    id: string
    name: string
    address: string
    segment: string
    archivedAt: string | null
  }>,
  subscriberId: string,
) {
  const id = subscriberId.trim()
  if (!id) return []
  const current = subscribers.find((item) => item.id === id && item.segment === "b2c" && !item.archivedAt)
  if (!current) return []
  const name = current.name.trim().toLocaleLowerCase("ru")
  const address = current.address.trim().toLocaleLowerCase("ru")
  return subscribers
    .filter(
      (item) =>
        !item.archivedAt &&
        item.segment === "b2c" &&
        item.name.trim().toLocaleLowerCase("ru") === name &&
        item.address.trim().toLocaleLowerCase("ru") === address,
    )
    .map((item) => item.id)
}
