export function homeCardAction(input: { arrived: boolean; hasPhoto: boolean }) {
  if (!input.arrived) return "go" as const
  if (!input.hasPhoto) return "photo" as const
  return "readings" as const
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
