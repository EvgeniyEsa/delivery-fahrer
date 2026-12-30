export const DRIVER_SHELL = "/driver"

export function driverAssetToKeep(entry: string, origin: string) {
  let url: URL
  try {
    url = new URL(entry)
  } catch {
    return null
  }
  if (url.origin !== origin || url.searchParams.has("_rsc")) return null
  const path = url.pathname
  const asset =
    path.startsWith("/_next/static") ||
    path.startsWith("/brand") ||
    (path.startsWith("/driver/") && /\.(png|json|svg|ico|webp|jpg)$/i.test(path))
  return asset ? `${path}${url.search}` : null
}

export function driverPagesToKeep(input: {
  pathname: string
  search: string
  navigationUrl: string | null
  controlled: boolean
  online: boolean
  shellCached: boolean
  pageCached: boolean
}) {
  if (!input.online) return []
  const page = `${input.pathname}${input.search}`
  const onTour = input.pathname === DRIVER_SHELL
  let servedByWorker = false
  if (input.controlled && input.navigationUrl) {
    try {
      const opened = new URL(input.navigationUrl)
      servedByWorker = `${opened.pathname}${opened.search}` === page
    } catch {
      servedByWorker = false
    }
  }
  const pages: string[] = []
  if (!servedByWorker && (onTour || !input.pageCached)) pages.push(page)
  if (!onTour && !input.shellCached) pages.push(DRIVER_SHELL)
  return pages
}
