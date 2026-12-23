export function bakerySlackCopyNeeded(previous: { copied?: boolean } | null | undefined) {
  return previous?.copied !== true
}
