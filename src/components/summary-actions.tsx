"use client"

import { ArrowDown, Printer } from "lucide-react"

import { buildSummaryPdf, type SummarySheet } from "@/lib/note-pdf"

const square =
  "inline-flex size-8 shrink-0 items-center justify-center border border-zinc-300 text-zinc-900"

export function SummaryActions({ sheet }: { sheet: SummarySheet }) {
  return (
    <span className="inline-flex items-center gap-1 print:hidden">
      <button
        type="button"
        aria-label="Herunterladen"
        title="Herunterladen"
        className={square}
        onClick={() => downloadSummary(sheet)}
      >
        <ArrowDown className="size-4" aria-hidden />
      </button>
      <button
        type="button"
        aria-label="Drucken"
        title="Drucken"
        className={square}
        onClick={(event) => printSummary(event.currentTarget)}
      >
        <Printer className="size-4" aria-hidden />
      </button>
    </span>
  )
}

function downloadSummary(sheet: SummarySheet) {
  const bytes = buildSummaryPdf(sheet)
  const file = new Blob([new Uint8Array(bytes)], { type: "application/pdf" })
  const url = URL.createObjectURL(file)
  const link = document.createElement("a")
  link.href = url
  link.download = `Zusammenfassung ${sheet.period.replaceAll(".", "-").replaceAll(" ", "")}.pdf`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function printSummary(button: HTMLButtonElement) {
  const block = button.closest("[data-summary-block]")
  const section = button.closest("section")
  const source = block?.querySelector("[data-summary]")
  if (!(source instanceof HTMLElement) || !section || !block) return
  const host = document.createElement("div")
  host.id = "zusammenfassung-print"
  const copy = source.cloneNode(true)
  if (!(copy instanceof HTMLElement)) return
  copy.querySelectorAll("button").forEach((node) => node.remove())
  const heading = document.createElement("div")
  heading.style.marginBottom = "12px"
  const title = document.createElement("h2")
  title.textContent = "Zusammenfassung"
  title.style.fontSize = "18px"
  title.style.fontWeight = "600"
  const meta = document.createElement("p")
  meta.textContent = [section.getAttribute("data-customer"), block.getAttribute("data-period")].filter(Boolean).join(" · ")
  meta.style.marginTop = "4px"
  meta.style.fontSize = "12px"
  heading.append(title, meta)
  copy.prepend(heading)
  copy.style.fontSize = "12pt"
  copy.style.width = "100%"
  copy.style.maxWidth = "none"
  copy.style.overflow = "visible"
  copy.style.paddingLeft = "0"
  copy.style.paddingRight = "0"
  host.append(copy)
  const style = document.createElement("style")
  style.textContent = `
    @page { size: A4 portrait; margin: 12mm; }
    @media print {
      html, body { height: auto !important; min-height: 0 !important; }
      body > *:not(#zusammenfassung-print) { display: none !important; }
      #zusammenfassung-print { display: block !important; width: 100% !important; }
      #zusammenfassung-print article,
      #zusammenfassung-print table {
        width: 100% !important;
        max-width: none !important;
      }
      #zusammenfassung-print th,
      #zusammenfassung-print td {
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }
      #zusammenfassung-print tbody tr:nth-child(odd) td { background-color: #ffffff !important; }
      #zusammenfassung-print tbody tr:nth-child(even) td { background-color: #e4e4e7 !important; }
    }
  `
  document.head.append(style)
  document.body.append(host)
  const done = () => {
    host.remove()
    style.remove()
    window.removeEventListener("afterprint", done)
  }
  window.addEventListener("afterprint", done)
  window.print()
}
