import { redirect } from "next/navigation"
import { connection } from "next/server"
import { Suspense } from "react"

export default function ZusammenfassungPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>
  searchParams: Promise<{ from?: string }>
}) {
  return (
    <Suspense fallback={null}>
      <ZusammenfassungRedirect params={params} searchParams={searchParams} />
    </Suspense>
  )
}

async function ZusammenfassungRedirect({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>
  searchParams: Promise<{ from?: string }>
}) {
  await connection()
  const { token } = await params
  const { from } = await searchParams
  const query = from && /^\d{4}-\d{2}-\d{2}$/.test(from) ? `?from=${from}` : ""
  redirect(`/order/${token}/lieferscheine${query}`)
  return null
}
