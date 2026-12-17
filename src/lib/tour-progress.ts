import { formatDriverClock } from "@/lib/delivery-date"
import { listDeliveryTimes } from "@/lib/delivery-log"
import { readRoutePlans } from "@/lib/route-plan-store"
import { subscriptionStopId } from "@/lib/route-stops"

export type TourProgress =
  | { kind: "no-tour" }
  | { kind: "not-on-tour" }
  | { kind: "done"; at: string }
  | { kind: "next" }
  | { kind: "ahead"; stops: number }

export function progressFromRoute(
  stopIds: string[],
  delivered: ReadonlyMap<string, string>,
  ownIds: ReadonlySet<string>,
): TourProgress {
  if (ownIds.size === 0) return { kind: "not-on-tour" }
  const own = stopIds.map((id, index) => ({ id, index })).filter((stop) => ownIds.has(stop.id))
  if (own.length === 0) return { kind: "not-on-tour" }
  const pending = own.find((stop) => !delivered.has(stop.id))
  if (!pending) {
    const clocks = own.flatMap((stop) => {
      const iso = delivered.get(stop.id)
      if (!iso) return []
      const clock = formatDriverClock(iso, "de-DE")
      return clock && clock !== "—" ? [clock] : []
    })
    return { kind: "done", at: clocks.join(", ") }
  }
  const stops = stopIds.slice(0, pending.index).filter((id) => !delivered.has(id)).length
  if (stops === 0) return { kind: "next" }
  return { kind: "ahead", stops }
}

export function tourProgressText(progress: TourProgress) {
  if (progress.kind === "no-tour") return "Die Tour ist heute noch nicht unterwegs."
  if (progress.kind === "not-on-tour") return "Heute steht keine Lieferung für Sie auf der Tour."
  if (progress.kind === "done") {
    return progress.at ? `Der Fahrer war schon bei Ihnen um ${progress.at}.` : "Der Fahrer war schon bei Ihnen."
  }
  if (progress.kind === "next") return "Sie sind der nächste Stopp."
  const word = progress.stops === 1 ? "Stopp" : "Stopps"
  return `Noch ${progress.stops} ${word} vor Ihnen.`
}

export async function tourProgress(subscriberIds: string[], day: string): Promise<TourProgress> {
  const ownIds = new Set(subscriberIds.filter(Boolean).map((id) => subscriptionStopId(id, day)))
  const plan = (await readRoutePlans())[day]
  if (!plan) return { kind: "no-tour" }
  return progressFromRoute(plan.stopIds, await listDeliveryTimes(), ownIds)
}
