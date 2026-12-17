import { cookies } from "next/headers"

import { DRIVER_COOKIE, verifyDriverSession } from "@/lib/driver-session"
import { readFuelPhoto } from "@/lib/driver-fuel-photo"
import { hasOfficeSession } from "@/lib/office-session"

export async function GET(request: Request) {
  const token = (await cookies()).get(DRIVER_COOKIE)?.value
  const allowed = (await verifyDriverSession(token)) || (await hasOfficeSession())
  if (!allowed) return new Response("Nicht angemeldet", { status: 401 })

  const day = new URL(request.url).searchParams.get("day") ?? ""
  const bytes = await readFuelPhoto(day)
  if (!bytes) return new Response("Foto nicht gefunden", { status: 404 })

  return new Response(Buffer.from(bytes), {
    headers: {
      "content-type": "image/jpeg",
      "cache-control": "private, max-age=86400",
    },
  })
}
