export function buttonAfterCollection(input: {
  driving: boolean
  collected: boolean
  photographed: boolean
}) {
  // The open card is the current leg as soon as the morning list appears.
  // That is not a drive yet: Ware abgeholt stays until the delivery note photo.
  if (input.photographed && (input.collected || input.driving)) return "go"
  return "collect"
}
