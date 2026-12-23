export function localTimeStampAction(input: { official: boolean; local: boolean }) {
  if (input.official) return "drop-local" as const
  if (input.local) return "leave" as const
  return "add" as const
}
