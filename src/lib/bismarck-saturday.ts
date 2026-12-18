export const BISMARCK_SUBSCRIBER_ID = "f95481a9-ec47-4a79-8136-0a4fef277b7f"

type Line = { name: string; quantity: number; article?: string }

export function splitBismarckLines<T extends Line>(
  _orderDay: string,
  lines: T[],
  _versions: Array<{ at: string | null; lines: T[] }>,
  _earlierDays: Array<{ day: string; lines: T[] }>,
) {
  return { main: lines, additions: [] as T[] }
}
