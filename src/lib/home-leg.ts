import { hasArrived } from "./arrived.ts"

export function homeArrived(meters: number | null) {
  return meters != null && hasArrived(meters)
}

export function homeCardAction(input: { arrived: boolean; hasPhoto: boolean }) {
  if (input.hasPhoto) return "readings" as const
  if (!input.arrived) return "go" as const
  return "photo" as const
}

export function showHomeLeg(input: { address: string; settled: boolean; liveDay: boolean }) {
  return input.liveDay && !input.settled && input.address.trim().length > 0
}

export function holdDayForHome(customersFinished: boolean, shiftSettled: boolean) {
  return customersFinished && !shiftSettled
}

export function homePromptOpen(input: { showHome: boolean; finished: boolean; dismissed: boolean }) {
  return input.showHome && input.finished && !input.dismissed
}
