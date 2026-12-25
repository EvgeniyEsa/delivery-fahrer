export type ReceiptDuplicateRow = {
  id: string
  date: string
  category: string
  gross: number
  seller: string
  invoiceNumber?: string
}

export function receiptSellerName(seller: string) {
  return String(seller ?? "").trim().slice(0, 80) || "Без названия"
}

export function receiptGrossAmount(gross: number) {
  return Math.round(gross * 100) / 100
}

export function findDuplicateReceipt<T extends ReceiptDuplicateRow>(
  rows: readonly T[],
  incoming: { date: string; category: string; gross: number; seller: string; invoiceNumber?: string },
) {
  const seller = receiptSellerName(incoming.seller)
  const gross = receiptGrossAmount(incoming.gross)
  const invoice = cleanInvoice(incoming.invoiceNumber)
  return (
    rows.find((row) => {
      const sameSeller = receiptSellerName(row.seller) === seller
      const storedInvoice = cleanInvoice(row.invoiceNumber)
      if (invoice || storedInvoice) {
        return Boolean(invoice) && storedInvoice === invoice && row.category === incoming.category && sameSeller
      }
      const sameFields = row.date === incoming.date && row.category === incoming.category && row.gross === gross && sameSeller
      return sameFields
    }) ?? null
  )
}

function cleanInvoice(value: string | undefined) {
  return (value ?? "").trim().toUpperCase()
}

export function receiptDuplicateIds(rows: readonly ReceiptDuplicateRow[]) {
  const ids = new Set<string>()
  for (const row of rows) {
    const hit = rows.find((other) => other.id !== row.id && findDuplicateReceipt([other], row))
    if (hit) ids.add(row.id)
  }
  return ids
}

export function receiptDuplicateWarning(existing: { seller: string; date: string; gross: number; invoiceNumber?: string }) {
  const amount = receiptGrossAmount(existing.gross).toFixed(2).replace(".", ",")
  const invoice = cleanInvoice(existing.invoiceNumber)
  const number = invoice ? `, Rechnung ${invoice}` : ""
  return `Этот чек уже есть в книге: ${receiptSellerName(existing.seller)}, ${existing.date}, ${amount} €${number}. Повтор не записан.`
}
