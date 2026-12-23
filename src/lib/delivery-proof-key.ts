const STOP = /^[A-Za-z0-9:_-]{1,200}$/
const SUBSCRIPTION = /^sub:([^:]+):/

export function deliveryProofClientKey(stopId: string) {
  const id = stopId.trim()
  if (!STOP.test(id)) return null
  const subscriber = SUBSCRIPTION.exec(id)?.[1]
  return subscriber ? `sub:${subscriber}` : id
}

export function deliveryProofFile(stopId: string) {
  const key = deliveryProofClientKey(stopId)
  if (!key) return null
  return `${key.replaceAll(":", "_")}.jpg`
}

export function deliveryProofSrc(stopId: string) {
  const key = deliveryProofClientKey(stopId)
  if (!key) return null
  return `/delivery-proof?stop=${encodeURIComponent(key)}`
}

export function deliveryProofPressAction(hasPhoto: boolean) {
  return hasPhoto ? ("view" as const) : ("camera" as const)
}

export function deliveryProofShown(input: { onRoad: boolean; hasPhoto: boolean }) {
  return input.onRoad || input.hasPhoto
}
