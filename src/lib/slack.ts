type SlackOrder = {
  name: string
  customer: string | null
}

export async function notifyNewOrders(orders: SlackOrder[]) {
  if (orders.length === 0) return

  if (!process.env.SLACK_WEBHOOK_URL?.trim()) {
    throw new Error("SLACK_WEBHOOK_URL is not set")
  }

  const text = orders
    .map(
      (order) =>
        `Новый заказ ${order.name} — ${order.customer?.trim() || "Без имени"}`,
    )
    .join("\n")

  await postSlackText(text)
}

export async function postSlackText(text: string) {
  const primary = process.env.SLACK_WEBHOOK_URL?.trim() ?? ""
  const copy = process.env.SLACK_ORDERS_COPY_WEBHOOK_URL?.trim() ?? ""
  const urls = [...new Set([primary, copy].filter(Boolean))]
  if (urls.length === 0 || !text.trim()) return

  let primaryError: Error | null = null
  await Promise.all(
    urls.map(async (url) => {
      try {
        const response = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text }),
          cache: "no-store",
        })
        if (!response.ok && url === primary) {
          const detail = (await response.text()).slice(0, 200)
          primaryError = new Error(
            `Slack webhook failed (${response.status})${detail ? `: ${detail}` : ""}`,
          )
        }
      } catch (error) {
        if (url === primary) {
          primaryError = error instanceof Error ? error : new Error("Slack webhook failed")
        }
      }
    }),
  )

  if (primaryError) throw primaryError
}
