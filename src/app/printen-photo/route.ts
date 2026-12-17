import { cookies } from "next/headers"

import { DRIVER_COOKIE, verifyDriverSession } from "@/lib/driver-session"
import { hasOfficeSession } from "@/lib/office-session"
import { readPrintenPhoto } from "@/lib/printen-photos"
import { hasPrintenSession } from "@/lib/printen-session"

export async function GET(request: Request) {
  const driver = await verifyDriverSession((await cookies()).get(DRIVER_COOKIE)?.value)
  if (!(await hasPrintenSession()) && !(await hasOfficeSession()) && !driver) {
    return new Response("Nicht angemeldet", { status: 401 })
  }
  const url = new URL(request.url)
  const party = url.searchParams.get("party") ?? ""
  const item = url.searchParams.get("item") ?? ""
  const photo = await readPrintenPhoto(party, item)
  if (!photo) return new Response("Foto nicht gefunden", { status: 404 })
  return new Response(Buffer.from(photo.bytes), {
    headers: {
      "content-type": photo.type,
      "cache-control": "private, max-age=86400",
    },
  })
}
