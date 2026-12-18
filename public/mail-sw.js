const TAG = "broetli-unread"

self.addEventListener("message", (event) => {
  const data = event.data
  if (!data || data.type !== "mail-badge") return
  event.waitUntil(applyBadge(data))
})

async function applyBadge(data) {
  const notes = await self.registration.getNotifications({ tag: TAG })
  if (!data.count) {
    for (const note of notes) note.close()
    return
  }
  await self.registration.showNotification(data.title, {
    tag: TAG,
    renotify: false,
    icon: "/brand/brotli-mark.png",
    badge: "/brand/brotli-mark.png",
  })
}
