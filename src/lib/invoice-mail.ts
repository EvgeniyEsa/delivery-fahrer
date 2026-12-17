import { formatEuro, formatInvoiceDate, invoiceTotals, type Invoice } from "@/lib/invoice-math"
import { sendTextMail } from "@/lib/mail"

export function invoiceLetter(invoice: Invoice) {
  const totals = invoiceTotals(invoice.lines)
  const lines = invoice.lines.map((line) => {
    const price = line.unitNet == null ? "—" : formatEuro(line.unitNet)
    const amount = line.amount == null ? "—" : formatEuro(line.amount)
    return `${line.name}: ${line.quantity} × ${price} = ${amount}`
  })
  return {
    subject: `Rechnung ${invoice.number}`,
    text: [
      `Guten Tag ${invoice.customerName},`,
      "",
      `anbei Ihre Rechnung ${invoice.number} für ${invoice.periodLabel}.`,
      "",
      ...lines,
      "",
      `Gesamt: ${formatEuro(totals.total)}`,
      `Bitte überweisen Sie den Betrag bis ${formatInvoiceDate(invoice.dueOn)}.`,
      "",
      "Bankverbindung: Evgenii Esaulko, Commerzbank",
      "IBAN DE10 3904 0013 0118 4407 00",
      "BIC COBADEFXXX",
      "",
      "Brötli",
      "Wolferskaul 4, 52078 Aachen",
      "info@broetli.com",
    ].join("\n"),
  }
}

export async function deliverInvoice(to: string, invoice: Invoice) {
  const letter = invoiceLetter(invoice)
  return sendTextMail(to, letter.subject, letter.text)
}
