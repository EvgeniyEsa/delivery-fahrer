"use client"

import { useActionState, useCallback } from "react"
import { useRouter } from "next/navigation"

import { clearFinanceUploadHold, saveFinanceReceipt, type ReceiptSaveState } from "@/app/(dashboard)/finance/actions"
import { ReceiptQueue, SCOPE_CATEGORIES } from "@/components/receipt-inbox"
import type { AuszugReceiptMatch } from "@/lib/finance-auszug"
import type { FinanceUploadHold } from "@/lib/finance-upload-hold"
import type { ReceiptRow } from "@/lib/receipt-sort"

export function FinanceUploadHoldPanel({
  hold,
  rows,
  auszug = [],
}: {
  hold: FinanceUploadHold | null
  rows: Array<ReceiptRow & { fileName?: string; invoiceNumber?: string }>
  auszug?: AuszugReceiptMatch[]
}) {
  const router = useRouter()
  const [saved, saveAction, saving] = useActionState(
    async (previous: ReceiptSaveState, formData: FormData) => {
      if (!hold) return previous
      formData.set("zipUploadId", hold.storageId)
      formData.set("receiptName", hold.name)
      return saveFinanceReceipt(previous, formData)
    },
    null,
  )
  const finish = useCallback(() => {
    if (!hold) return
    void clearFinanceUploadHold(hold.column).then(() => router.refresh())
  }, [hold, router])
  if (!hold) return null
  const read = {
    ok: true as const,
    ...hold.entries[0]!,
    entries: hold.entries,
    zipUploadId: hold.storageId,
    skippedMatched: hold.skippedMatched,
  }
  const current = hold.entries[hold.index]
  return (
    <section data-finance-upload-hold="" className="flex h-full min-w-0 max-w-full flex-col gap-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
      <h2 className="font-medium">Загруженное</h2>
      <p className="break-words text-sm">{hold.kind === "zip" ? "Архив" : "Чек"}: {hold.name}</p>
      <p className="flex min-w-0 flex-wrap items-baseline gap-x-2 text-sm text-muted-foreground">
        {current?.date ? <span data-finance-upload-hold-date="" className="shrink-0 text-foreground">{current.date}</span> : null}
        <span className="min-w-0 break-words">
          {Math.min(hold.index + 1, hold.entries.length)} из {hold.entries.length}
          {current ? `: ${current.fileName}` : ""}
        </span>
      </p>
      {hold.skippedMatched > 0 ? <p className="text-sm text-muted-foreground">Пропущено {hold.skippedMatched}: уже загружены и совпали с проводкой.</p> : null}
      <ul className="max-h-40 overflow-auto text-sm">
        {hold.entries.map((entry, index) => (
          <li key={`${entry.entry}:${index}`} className={index === hold.index ? "font-semibold" : "text-muted-foreground"}>
            {index + 1}. {entry.fileName}
          </li>
        ))}
      </ul>
      <ReceiptQueue
        read={read}
        file={null}
        zipUploadId={hold.storageId}
        uploadName={hold.name}
        startIndex={hold.index}
        action={saveAction}
        saving={saving}
        saved={saved}
        scope={hold.column}
        allowed={SCOPE_CATEGORIES[hold.column]}
        rows={rows}
        auszug={auszug}
        onFinished={finish}
      />
    </section>
  )
}
