import { readDataText } from "./stored-json.ts"

export type HeidbuechelExpense = {
  id: string
  kind: "purchase"
  party: "Heidbüchel"
  invoiceNumber: string
  invoiceDate: string
  periodFrom: string
  periodTo: string
  amountGross: number
  goodsValue: number
  vat: number
  vatRate: 7
  currency: "EUR"
  pdf: string
  storagePdf?: string
  priceList: string
}

const FILE = "heidbuechel-expenses.json"

export function readHeidbuechelExpenses(value: unknown): HeidbuechelExpense[] {
  if (!value || typeof value !== "object") return []
  const records = (value as { records?: unknown }).records
  if (!Array.isArray(records)) return []
  return records.flatMap((record) => {
    if (!record || typeof record !== "object") return []
    const row = record as Partial<HeidbuechelExpense>
    if (row.kind !== "purchase" || row.party !== "Heidbüchel") return []
    if (typeof row.id !== "string" || typeof row.invoiceNumber !== "string") return []
    if (typeof row.pdf !== "string" || typeof row.priceList !== "string") return []
    if (typeof row.amountGross !== "number" || typeof row.invoiceDate !== "string") return []
    return [row as HeidbuechelExpense]
  })
}

export async function listHeidbuechelExpenses(): Promise<HeidbuechelExpense[]> {
  try {
    return readHeidbuechelExpenses(JSON.parse(await readDataText(FILE)))
  } catch {
    return []
  }
}
