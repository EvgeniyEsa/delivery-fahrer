import { readDeliveryProof } from "@/lib/delivery-proof"
import { requireDriverSession } from "@/lib/driver-auth"

export async function GET(request: Request) {
  await requireDriverSession()
  const stopId = new URL(request.url).searchParams.get("stop") ?? ""
  const bytes = await readDeliveryProof(stopId)
  if (!bytes) return new Response("Фото не найдено", { status: 404 })
  return new Response(Buffer.from(bytes), {
    headers: {
      "content-type": "image/jpeg",
      "cache-control": "private, max-age=86400",
    },
  })
}
