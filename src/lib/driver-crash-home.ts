export function driverCrashHome(pathname: string) {
  const path = pathname.split("?")[0] ?? ""
  return path === "/driver" || path.startsWith("/driver/")
}

export function driverCrashReload(pathname: string) {
  return driverCrashHome(pathname) ? "/driver" : pathname.split("?")[0] || "/office/login"
}
