import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  applyMailIconBadge,
  iconBadgeCount,
  nextMenuBadge,
  planMailIconBadge,
  type BadgeHost,
  type BadgePermission,
} from "./mail-icon-badge.ts"

function host(permission: BadgePermission, answer: BadgePermission = permission) {
  const calls: string[] = []
  const fake: BadgeHost = {
    permission,
    requestPermission: async () => {
      calls.push("ask")
      return answer
    },
    setAppBadge: async (count) => {
      calls.push(`set:${count}`)
    },
    clearAppBadge: async () => {
      calls.push("clear")
    },
    showNotification: async (title) => {
      calls.push(`show:${title}`)
    },
    closeNotification: async () => {
      calls.push("close")
    },
  }
  return { calls, fake }
}

describe("mail icon badge", () => {
  it("sums known mailboxes and skips when every count is unknown", () => {
    assert.equal(iconBadgeCount([1, null, 2, 0]), 3)
    assert.equal(iconBadgeCount([null, null]), null)
  })

  it("does not touch the icon when the server could not count mail", async () => {
    const { calls, fake } = host("granted")
    await applyMailIconBadge([null, null, null, null], fake)
    assert.deepEqual(calls, [])
  })

  it("clears the icon and the Xiaomi notification when nothing is unread", async () => {
    const { calls, fake } = host("granted")
    await applyMailIconBadge([0, 0, 0, 0], fake)
    assert.deepEqual(calls, ["clear", "close"])
  })

  it("sets the badge and one notification with the total, not one note per mailbox", async () => {
    const { calls, fake } = host("granted")
    await applyMailIconBadge([2, 3, null, 1], fake)
    assert.deepEqual(planMailIconBadge([2, 3, null, 1], "granted").notification, "show")
    assert.deepEqual(calls, ["set:6", "show:6 непрочитанных писем"])
  })

  it("uses the singular title for one letter", () => {
    assert.equal(planMailIconBadge([1], "granted").title, "1 непрочитанное письмо")
  })

  it("asks once, then shows the notification after the person allows it", async () => {
    const { calls, fake } = host("default", "granted")
    await applyMailIconBadge([4], fake)
    assert.deepEqual(calls, ["ask", "set:4", "show:4 непрочитанных писем"])
  })

  it("still sets the badge when Xiaomi or Chrome refuses notifications", async () => {
    const denied = host("denied")
    await applyMailIconBadge([4], denied.fake)
    assert.deepEqual(denied.calls, ["set:4"])

    const refused = host("default", "denied")
    await applyMailIconBadge([4], refused.fake)
    assert.deepEqual(refused.calls, ["ask", "set:4"])
  })

  it("keeps the badge when the permission prompt throws", async () => {
    const calls: string[] = []
    const fake: BadgeHost = {
      permission: "default",
      requestPermission: async () => {
        throw new Error("gesture")
      },
      setAppBadge: async (count) => {
        calls.push(`set:${count}`)
      },
      clearAppBadge: async () => {
        calls.push("clear")
      },
      showNotification: async (title) => {
        calls.push(`show:${title}`)
      },
      closeNotification: async () => {
        calls.push("close")
      },
    }
    await applyMailIconBadge([2], fake)
    assert.deepEqual(calls, ["set:2"])
  })

  it("updates the sidebar total while the user is on another page", () => {
    assert.equal(nextMenuBadge(1, [2, 0, 1, null]), 3)
    assert.equal(nextMenuBadge(3, [0, 0, 0, 0]), 0)
  })

  it("keeps the sidebar number when a poll away from the mail page fails", () => {
    assert.equal(nextMenuBadge(4, [null, null, null, null]), 4)
    assert.equal(nextMenuBadge(null, [null]), null)
  })

  it("replaces the previous total instead of leaving the old notification", async () => {
    const { calls, fake } = host("granted")
    await applyMailIconBadge([5], fake)
    await applyMailIconBadge([0], fake)
    assert.deepEqual(calls, ["set:5", "show:5 непрочитанных писем", "clear", "close"])
  })
})
