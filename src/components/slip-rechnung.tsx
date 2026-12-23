"use client"

import { useState } from "react"

import { AmazonInvoiceUpload } from "@/components/amazon-invoice-upload"
import { InvoiceDocument } from "@/components/invoice-document"
import type { Invoice } from "@/lib/invoice-math"

export function SlipRechnung({
  from,
  to,
  nextNumber,
  manualNumber = false,
}: {
  from: string
  to: string
  nextNumber: string
  manualNumber?: boolean
}) {
  const [invoice, setInvoice] = useState<Invoice | null>(null)

  return (
    <div className="flex flex-col gap-6">
      <AmazonInvoiceUpload
        segment="b2c"
        from={from}
        to={to}
        nextNumber={nextNumber}
        manualNumber={manualNumber}
        onCreated={setInvoice}
      />
      {invoice ? <InvoiceDocument invoice={invoice} /> : null}
    </div>
  )
}
