export const FINANCE_IDLE_MS = 5 * 60 * 1000

export function financeIdleDue(lastActivity: number, now: number, idleMs = FINANCE_IDLE_MS) {
  return now - lastActivity >= idleMs
}
