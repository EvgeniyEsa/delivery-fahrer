export function mailBodyBoxHeight(scrollHeight: number, minHeight: number) {
  const content = Number.isFinite(scrollHeight) && scrollHeight > 0 ? Math.ceil(scrollHeight) : 0
  const floor = Number.isFinite(minHeight) && minHeight > 0 ? Math.ceil(minHeight) : 0
  return Math.max(content, floor)
}
