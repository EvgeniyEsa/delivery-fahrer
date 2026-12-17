import { redirect } from "next/navigation"
import { Suspense, type ReactNode } from "react"

export default function BestellungenPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  return (
    <Suspense fallback={null}>
      <Forward searchParams={searchParams} />
    </Suspense>
  )
}

async function Forward({ searchParams }: { searchParams: Promise<{ date?: string }> }): Promise<ReactNode> {
  const date = (await searchParams).date
  const day = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? `&date=${date}` : ""
  redirect(`/printen?tab=bestellungen${day}`)
}
