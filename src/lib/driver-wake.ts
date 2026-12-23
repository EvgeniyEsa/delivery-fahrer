export type DriverWakeLock = {
  release: () => Promise<void>
}

export type DriverWakeNavigator = {
  wakeLock?: {
    request: (type: "screen") => Promise<DriverWakeLock>
  }
}

export async function holdDriverScreen(nav: DriverWakeNavigator) {
  if (!nav.wakeLock?.request) return null
  try {
    return await nav.wakeLock.request("screen")
  } catch {
    return null
  }
}

export async function releaseDriverScreen(lock: DriverWakeLock | null) {
  if (!lock) return
  try {
    await lock.release()
  } catch {
    // The browser already dropped the lock.
  }
}
