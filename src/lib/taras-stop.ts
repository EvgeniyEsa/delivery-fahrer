export const TARAS_NAME = "Тарас Бульба"
export const TARAS_ADDRESS = "Ellerhofweg 15, 52078 Aachen"
export const TARAS_LATITUDE = 50.7513619
export const TARAS_LONGITUDE = 6.1669031

export type TarasStop = {
  id: string
  number: string
  customer: string
  phone: string
  address: string
  latitude: number
  longitude: number
  summary: string
  note: string
  status: "pending" | "delivered"
  deliveredAt: string | null
  canComplete: false
  bakery: ""
  items: []
  deliveryPrice: null
}

export function tarasStopId(day: string) {
  return `taras:${day}`
}

export function isTarasStop(id: string) {
  return id.startsWith("taras:")
}

export function tarasDriverStop(day: string, deliveredAt: string | null): TarasStop {
  return {
    id: tarasStopId(day),
    number: "",
    customer: TARAS_NAME,
    phone: "",
    address: TARAS_ADDRESS,
    latitude: TARAS_LATITUDE,
    longitude: TARAS_LONGITUDE,
    summary: "",
    note: "",
    status: deliveredAt ? "delivered" : "pending",
    deliveredAt,
    canComplete: false,
    bakery: "",
    items: [],
    deliveryPrice: null,
  }
}

export function withTarasStop<T extends { id: string; postal?: boolean }>(
  stops: T[],
  day: string,
  deliveredAt: string | null,
): Array<T | TarasStop> {
  const id = tarasStopId(day)
  const rest = stops.filter((stop) => stop.id !== id)
  const route = rest.filter((stop) => !stop.postal)
  const postal = rest.filter((stop) => stop.postal)
  return [...route, tarasDriverStop(day, deliveredAt), ...postal]
}
