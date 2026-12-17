import { cookies } from "next/headers"

import { DRIVER_COOKIE, verifyDriverSession } from "@/lib/driver-session"
import { readPostalTicket } from "@/lib/postal-ticket-store"

export async function GET(request: Request) {
  const token = (await cookies()).get(DRIVER_COOKIE)?.value
  if (!(await verifyDriverSession(token))) {
    return new Response("Фото не найдено", { status: 401 })
  }
  const url = new URL(request.url)
  const bytes = await readPostalTicket(url.searchParams.get("day") ?? "", url.searchParams.get("order") ?? "")
  if (!bytes) return new Response("Фото не найдено", { status: 404 })

  return new Response(Buffer.from(bytes), {
    headers: {
      "content-type": "image/jpeg",
      "cache-control": "private, max-age=60",
    },
  })
}
