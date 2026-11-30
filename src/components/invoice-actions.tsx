"use client"

import { ArrowDown, Printer } from "lucide-react"

import { pinInvoiceSheet } from "@/lib/invoice-sheet-layout"
import { buildNotePdf, type NoteLogo } from "@/lib/note-pdf"
import { formatEuro, formatInvoiceDate, invoiceTotals, type Invoice } from "@/lib/invoice-math"

const square =
  "inline-flex size-8 shrink-0 items-center justify-center border border-zinc-300 text-zinc-900"

export function InvoiceActions({ invoice }: { invoice: Invoice }) {
  return (
    <span className="inline-flex items-center gap-1 print:hidden">
      <button
        type="button"
        aria-label="Herunterladen"
        title="Herunterladen"
        className={square}
        onClick={() => void downloadInvoice(invoice)}
      >
        <ArrowDown className="size-4" aria-hidden />
      </button>
      <button
        type="button"
        aria-label="Drucken"
        title="Drucken"
        className={square}
        onClick={(event) => printInvoice(event.currentTarget, invoice.number)}
      >
        <Printer className="size-4" aria-hidden />
      </button>
    </span>
  )
}

async function downloadInvoice(invoice: Invoice) {
  const totals = invoiceTotals(invoice.lines)
  const bytes = buildNotePdf(
    {
      title: `Rechnung ${invoice.number}`,
      date: `Liefertermine: ${invoice.periodLabel}`,
      customer: invoice.customerName,
      address: invoice.customerLines.join(", "),
      rows: invoice.lines.map((line) => ({
        name: `${line.name} · ${line.quantity} × ${line.unitNet == null ? "" : formatEuro(line.unitNet)}${line.discountPercent ? ` · nach ${line.discountPercent}%` : ""}`,
        quantity: line.amount == null ? "" : formatEuro(line.amount),
      })),
      totalLabel: "Gesamt",
      total: formatEuro(totals.total),
      notes: [
        `Rechnungsdatum: ${formatInvoiceDate(invoice.issuedOn)}`,
        `Fälligkeitsdatum: ${formatInvoiceDate(invoice.dueOn)}`,
        ...(invoice.segment === "b2c" ? ["MwSt. inklusive"] : []),
        "Bitte überweisen Sie den Betrag auf das unten genannte Konto.",
        "Evgenii Esaulko, Commerzbank",
        "IBAN DE10 3904 0013 0118 4407 00",
        "BIC COBADEFXXX",
      ],
    },
    await loadLogo(),
  )
  const file = new Blob([new Uint8Array(bytes)], { type: "application/pdf" })
  const url = URL.createObjectURL(file)
  const link = document.createElement("a")
  link.href = url
  link.download = `${invoice.number}.pdf`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function printInvoice(button: HTMLButtonElement, number: string) {
  const article = button.closest("article")
  if (!article) return
  const host = document.createElement("div")
  host.id = "rechnung-print"
  const copy = article.cloneNode(true)
  if (!(copy instanceof HTMLElement)) return
  copy.querySelectorAll("button").forEach((node) => node.remove())
  host.append(copy)
  const style = document.createElement("style")
  style.textContent = `
    @page { size: A4; margin: 10mm; }
    @media print {
      html, body { height: auto !important; min-height: 0 !important; }
      body > *:not(#rechnung-print) { display: none !important; }
      #rechnung-print { display: block !important; }
      #rechnung-print article {
        break-after: auto !important;
        page-break-after: auto !important;
        width: 190mm !important;
        max-width: none !important;
      }
    }
  `
  document.head.append(style)
  document.body.append(host)
  const releaseSheet = pinInvoiceSheet(copy)
  const done = () => {
    document.title = previousTitle
    releaseSheet()
    host.remove()
    style.remove()
    window.removeEventListener("afterprint", done)
  }
  const previousTitle = document.title
  document.title = `Rechnung ${number}`
  window.addEventListener("afterprint", done)
  window.print()
}

async function loadLogo(): Promise<NoteLogo | null> {
  try {
    const image = new Image()
    image.src = "/brand/brotli.png"
    await image.decode()
    const canvas = document.createElement("canvas")
    canvas.width = image.naturalWidth
    canvas.height = image.naturalHeight
    const context = canvas.getContext("2d")
    if (!context) return null
    context.fillStyle = "#ffffff"
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(image, 0, 0)
    const binary = atob(canvas.toDataURL("image/jpeg", 0.9).split(",")[1] ?? "")
    const jpeg = new Uint8Array(binary.length)
    for (let index = 0; index < binary.length; index += 1) jpeg[index] = binary.charCodeAt(index)
    return { jpeg, width: image.naturalWidth, height: image.naturalHeight }
  } catch {
    return null
  }
}
