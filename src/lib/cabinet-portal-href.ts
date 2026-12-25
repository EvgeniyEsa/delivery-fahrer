const PORTAL_ORIGIN = "https://order.broetli.com"

export function cabinetPortalHref(href: string) {
  const value = href.trim()
  if (!value || value.includes("/order/login")) return ""
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return ""
  }
  if (url.origin !== PORTAL_ORIGIN || url.search || url.hash) return ""
  if (/^\/abo\/[^/]+$/.test(url.pathname) || /^\/order\/[^/]+$/.test(url.pathname)) return url.toString()
  return ""
}
