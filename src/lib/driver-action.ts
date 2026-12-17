export function buttonAfterCollection(input: {
  driving: boolean
  collected: boolean
  photographed: boolean
}) {
  if (input.driving || (input.collected && input.photographed)) return "go"
  return "collect"
}
