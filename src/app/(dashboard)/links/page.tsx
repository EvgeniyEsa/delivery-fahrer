import type { Metadata } from "next"
import { connection } from "next/server"

import { PurchaseLinks } from "@/components/purchase-links"
import { loadPurchaseLinks } from "@/lib/purchase-links-file"

export const metadata: Metadata = {
  title: "Закупки",
}

export default async function PurchaseLinksPage() {
  await connection()
  const book = await loadPurchaseLinks()
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Закупки</h1>
        <p className="max-w-3xl text-sm text-muted-foreground">
          Ссылки, где закупаем коробки, лицензии, упаковку и прочее. Новую ссылку можно добавить ниже.
        </p>
      </div>
      <PurchaseLinks book={book} />
    </div>
  )
}
