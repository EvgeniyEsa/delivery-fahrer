export type BadgePermission = "default" | "granted" | "denied" | "unsupported"

export type BadgeHost = {
  permission: BadgePermission
  requestPermission: () => Promise<BadgePermission>
  setAppBadge: (count: number) => Promise<void>
  clearAppBadge: () => Promise<void>
  showNotification: (title: string) => Promise<void>
  closeNotification: () => Promise<void>
}

export type MailIconPlan = {
  appBadge: "skip" | "clear" | number
  notification: "skip" | "close" | "show"
  askPermission: boolean
  title: string
}

export function printenMailBadgeText(count: number | null) {
  if (count == null || count <= 0) return ""
  return count > 99 ? "99+" : String(count)
}

export function nextMenuBadge(previous: number | null, counts: Array<number | null>): number | null {
  const next = iconBadgeCount(counts)
  return next == null ? previous : next
}

export function iconBadgeCount(counts: Array<number | null>): number | null {
  const known = counts.filter((count): count is number => typeof count === "number" && count >= 0)
  if (known.length === 0) return null
  return known.reduce((sum, count) => sum + count, 0)
}

export function mailBadgeTitle(count: number): string {
  if (count === 1) return "1 непрочитанное письмо"
  return `${count} непрочитанных писем`
}

// Xiaomi (MIUI / HyperOS) ignores navigator.setAppBadge on a Chrome icon.
// The launcher number comes from a real notification, so a granted permission
// still posts one replaceable note. A denied permission can only try the badge API.
export function planMailIconBadge(
  counts: Array<number | null>,
  permission: BadgePermission,
): MailIconPlan {
  const count = iconBadgeCount(counts)
  if (count == null) {
    return { appBadge: "skip", notification: "skip", askPermission: false, title: "" }
  }
  if (count === 0) {
    return { appBadge: "clear", notification: "close", askPermission: false, title: "" }
  }
  const title = mailBadgeTitle(count)
  if (permission === "granted") {
    return { appBadge: count, notification: "show", askPermission: false, title }
  }
  if (permission === "default") {
    return { appBadge: count, notification: "skip", askPermission: true, title }
  }
  return { appBadge: count, notification: "skip", askPermission: false, title }
}

export async function applyMailIconBadge(counts: Array<number | null>, host: BadgeHost) {
  let permission = host.permission
  let plan = planMailIconBadge(counts, permission)
  if (plan.askPermission) {
    try {
      permission = await host.requestPermission()
    } catch {
      permission = "denied"
    }
    plan = planMailIconBadge(counts, permission)
  }
  if (plan.appBadge === "clear") await host.clearAppBadge()
  else if (typeof plan.appBadge === "number") await host.setAppBadge(plan.appBadge)
  if (plan.notification === "close") await host.closeNotification()
  if (plan.notification === "show") await host.showNotification(plan.title)
}
