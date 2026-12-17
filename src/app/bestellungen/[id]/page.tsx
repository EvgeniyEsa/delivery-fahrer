import { redirect } from "next/navigation"
import { Suspense, type ReactNode } from "react"

export default function BestellungenCustomerPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ date?: string }>
}) {
  return (
    <Suspense fallback={null}>
      <Forward params={params} searchParams={searchParams} />
    </Suspense>
  )
}

async function Forward({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ date?: string }>
}): Promise<ReactNode> {
  const [{ id }, query] = await Promise.all([params, searchParams])
  const day = query.date && /^\d{4}-\d{2}-\d{2}$/.test(query.date) ? `&date=${query.date}` : ""
  redirect(`/printen?tab=bestellungen&kunde=${encodeURIComponent(id)}${day}`)
}
