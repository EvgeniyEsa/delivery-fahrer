export type TaxLine = {
  label: string
  amount: number
}

export type TaxMonth = {
  month: string
  source: string
  issuedOn: string
  form: string
  lines: TaxLine[]
}

export type TaxNotice = {
  documentDate: string
  month: string
  taxYear: number
  authority: string
  type: string
  amountEuro: number
  status: string
  note: string
}

export const TAX_MONTHS: TaxMonth[] = [
  {
    month: "2025-10",
    source: "Auswertung 4Q2025",
    issuedOn: "2026-02-20",
    form: "DATEV-BWA",
    lines: [
      { label: "Umsatzerlöse", amount: 5959.12 },
      { label: "Material-/Wareneinkauf", amount: 1507.34 },
      { label: "Rohertrag", amount: 4451.78 },
      { label: "So. betr. Erlöse", amount: 0.00 },
      { label: "Betrieblicher Rohertrag", amount: 4451.78 },
      { label: "Personalkosten", amount: 69.14 },
      { label: "Betriebliche Steuern", amount: 0.00 },
      { label: "Versicherungen/Beiträge", amount: 32.07 },
      { label: "Fahrzeugkosten", amount: 731.55 },
      { label: "Werbe-/Reisekosten", amount: 412.96 },
      { label: "Reparatur/Instandhaltung", amount: 0.00 },
      { label: "Sonstige Kosten", amount: 557.36 },
      { label: "Gesamtkosten", amount: 1803.08 },
      { label: "Betriebsergebnis", amount: 2648.70 },
      { label: "Vorläufiges Ergebnis", amount: 2648.70 }
    ],
  },
  {
    month: "2025-11",
    source: "Auswertung 4Q2025",
    issuedOn: "2026-02-20",
    form: "DATEV-BWA",
    lines: [
      { label: "Umsatzerlöse", amount: 5838.70 },
      { label: "Material-/Wareneinkauf", amount: 2091.92 },
      { label: "Rohertrag", amount: 3746.78 },
      { label: "So. betr. Erlöse", amount: 0.00 },
      { label: "Betrieblicher Rohertrag", amount: 3746.78 },
      { label: "Personalkosten", amount: 69.14 },
      { label: "Betriebliche Steuern", amount: 0.00 },
      { label: "Versicherungen/Beiträge", amount: 102.34 },
      { label: "Fahrzeugkosten", amount: 1676.05 },
      { label: "Werbe-/Reisekosten", amount: 673.63 },
      { label: "Reparatur/Instandhaltung", amount: 0.00 },
      { label: "Sonstige Kosten", amount: 668.55 },
      { label: "Gesamtkosten", amount: 3189.71 },
      { label: "Betriebsergebnis", amount: 557.07 },
      { label: "Vorläufiges Ergebnis", amount: 557.07 }
    ],
  },
  {
    month: "2025-12",
    source: "Auswertung 4Q2025",
    issuedOn: "2026-02-20",
    form: "DATEV-BWA",
    lines: [
      { label: "Umsatzerlöse", amount: 5413.82 },
      { label: "Material-/Wareneinkauf", amount: 2629.60 },
      { label: "Rohertrag", amount: 2784.22 },
      { label: "So. betr. Erlöse", amount: 270.00 },
      { label: "Betrieblicher Rohertrag", amount: 3054.22 },
      { label: "Personalkosten", amount: 69.14 },
      { label: "Betriebliche Steuern", amount: 0.00 },
      { label: "Versicherungen/Beiträge", amount: 32.07 },
      { label: "Fahrzeugkosten", amount: 1243.90 },
      { label: "Werbe-/Reisekosten", amount: 36.21 },
      { label: "Reparatur/Instandhaltung", amount: 0.00 },
      { label: "Sonstige Kosten", amount: 1174.11 },
      { label: "Gesamtkosten", amount: 2555.43 },
      { label: "Betriebsergebnis", amount: 498.79 },
      { label: "Vorläufiges Ergebnis", amount: 498.79 }
    ],
  },
  {
    month: "2026-01",
    source: "Auswertung 1Q2026",
    issuedOn: "2026-05-11",
    form: "Einnahmen-Ausgaben-BWA",
    lines: [
      { label: "Erlöse aus betrieblicher Tätigkeit", amount: 5872.63 },
      { label: "Sonstige Erlöse", amount: 2032.73 },
      { label: "Summe der Erlöse", amount: 7905.36 },
      { label: "Umsatzsteuer", amount: 933.46 },
      { label: "Betriebseinnahmen", amount: 8838.82 },
      { label: "Material-/Wareneinkauf", amount: 1920.34 },
      { label: "Fremdleistungen", amount: 0.00 },
      { label: "Personalkosten", amount: 69.14 },
      { label: "Steuern, Versicherungen, Beiträge", amount: 191.19 },
      { label: "Fahrzeugkosten", amount: 584.85 },
      { label: "Werbe-/Reisekosten", amount: 67.36 },
      { label: "Verschiedene Kosten", amount: 308.88 },
      { label: "Summe der Kosten", amount: 3141.76 },
      { label: "Vorsteuer", amount: 99.86 },
      { label: "Umsatzsteuer-Zahlung", amount: 0.00 },
      { label: "Betriebsausgaben", amount: 3241.62 },
      { label: "Vorläufiges Ergebnis", amount: 5597.20 }
    ],
  },
  {
    month: "2026-02",
    source: "Auswertung 1Q2026",
    issuedOn: "2026-05-11",
    form: "Einnahmen-Ausgaben-BWA",
    lines: [
      { label: "Erlöse aus betrieblicher Tätigkeit", amount: 5718.39 },
      { label: "Sonstige Erlöse", amount: 8.48 },
      { label: "Summe der Erlöse", amount: 5726.87 },
      { label: "Umsatzsteuer", amount: 512.29 },
      { label: "Betriebseinnahmen", amount: 6239.16 },
      { label: "Material-/Wareneinkauf", amount: 3344.30 },
      { label: "Fremdleistungen", amount: 29.41 },
      { label: "Personalkosten", amount: 69.14 },
      { label: "Steuern, Versicherungen, Beiträge", amount: 32.07 },
      { label: "Fahrzeugkosten", amount: 603.42 },
      { label: "Werbe-/Reisekosten", amount: 361.98 },
      { label: "Verschiedene Kosten", amount: 436.05 },
      { label: "Summe der Kosten", amount: 4876.37 },
      { label: "Vorsteuer", amount: 190.25 },
      { label: "Umsatzsteuer-Zahlung", amount: 1118.49 },
      { label: "Betriebsausgaben", amount: 6185.11 },
      { label: "Vorläufiges Ergebnis", amount: 54.05 }
    ],
  },
  {
    month: "2026-03",
    source: "Auswertung 1Q2026",
    issuedOn: "2026-05-11",
    form: "Einnahmen-Ausgaben-BWA",
    lines: [
      { label: "Erlöse aus betrieblicher Tätigkeit", amount: 4828.15 },
      { label: "Sonstige Erlöse", amount: 37.01 },
      { label: "Summe der Erlöse", amount: 4865.16 },
      { label: "Umsatzsteuer", amount: 338.33 },
      { label: "Betriebseinnahmen", amount: 5203.49 },
      { label: "Material-/Wareneinkauf", amount: 1407.66 },
      { label: "Fremdleistungen", amount: 0.00 },
      { label: "Personalkosten", amount: 69.14 },
      { label: "Steuern, Versicherungen, Beiträge", amount: 32.07 },
      { label: "Fahrzeugkosten", amount: 749.44 },
      { label: "Werbe-/Reisekosten", amount: 208.79 },
      { label: "Verschiedene Kosten", amount: 332.02 },
      { label: "Summe der Kosten", amount: 2799.12 },
      { label: "Vorsteuer", amount: 80.84 },
      { label: "Umsatzsteuer-Zahlung", amount: 0.00 },
      { label: "Betriebsausgaben", amount: 2879.96 },
      { label: "Vorläufiges Ergebnis", amount: 2323.53 }
    ],
  },
  {
    month: "2026-04",
    source: "Auswertung 2Q2026",
    issuedOn: "2026-08-15",
    form: "Einnahmen-Ausgaben-BWA",
    lines: [
      { label: "Erlöse aus betrieblicher Tätigkeit", amount: 8155.56 },
      { label: "Sonstige Erlöse", amount: 0.00 },
      { label: "Summe der Erlöse", amount: 8155.56 },
      { label: "Umsatzsteuer", amount: 864.40 },
      { label: "Betriebseinnahmen", amount: 9019.96 },
      { label: "Material-/Wareneinkauf", amount: 2444.58 },
      { label: "Fremdleistungen", amount: 1504.87 },
      { label: "Personalkosten", amount: 0.00 },
      { label: "Steuern, Versicherungen, Beiträge", amount: 0.00 },
      { label: "Fahrzeugkosten", amount: 826.53 },
      { label: "Werbe-/Reisekosten", amount: 14.45 },
      { label: "Verschiedene Kosten", amount: 226.00 },
      { label: "Summe der Kosten", amount: 5016.43 },
      { label: "Vorsteuer", amount: 97.84 },
      { label: "Umsatzsteuer-Zahlung", amount: 0.00 },
      { label: "Betriebsausgaben", amount: 5114.27 },
      { label: "Vorläufiges Ergebnis", amount: 3905.69 }
    ],
  },
  {
    month: "2026-05",
    source: "Auswertung 2Q2026",
    issuedOn: "2026-08-15",
    form: "Einnahmen-Ausgaben-BWA",
    lines: [
      { label: "Erlöse aus betrieblicher Tätigkeit", amount: 7426.72 },
      { label: "Sonstige Erlöse", amount: 0.00 },
      { label: "Summe der Erlöse", amount: 7426.72 },
      { label: "Umsatzsteuer", amount: 725.09 },
      { label: "Betriebseinnahmen", amount: 8151.81 },
      { label: "Material-/Wareneinkauf", amount: 1487.27 },
      { label: "Fremdleistungen", amount: 68.38 },
      { label: "Personalkosten", amount: 24.26 },
      { label: "Steuern, Versicherungen, Beiträge", amount: 0.00 },
      { label: "Fahrzeugkosten", amount: 887.42 },
      { label: "Werbe-/Reisekosten", amount: 362.34 },
      { label: "Verschiedene Kosten", amount: 244.90 },
      { label: "Summe der Kosten", amount: 3074.57 },
      { label: "Vorsteuer", amount: 36.04 },
      { label: "Umsatzsteuer-Zahlung", amount: 0.00 },
      { label: "Betriebsausgaben", amount: 3110.61 },
      { label: "Vorläufiges Ergebnis", amount: 5041.20 }
    ],
  },
  {
    month: "2026-06",
    source: "Auswertung 2Q2026",
    issuedOn: "2026-08-15",
    form: "Einnahmen-Ausgaben-BWA",
    lines: [
      { label: "Erlöse aus betrieblicher Tätigkeit", amount: 8380.75 },
      { label: "Sonstige Erlöse", amount: 0.00 },
      { label: "Summe der Erlöse", amount: 8380.75 },
      { label: "Umsatzsteuer", amount: 586.60 },
      { label: "Betriebseinnahmen", amount: 8967.35 },
      { label: "Material-/Wareneinkauf", amount: 5074.87 },
      { label: "Fremdleistungen", amount: 231.80 },
      { label: "Personalkosten", amount: 67.64 },
      { label: "Steuern, Versicherungen, Beiträge", amount: 0.00 },
      { label: "Fahrzeugkosten", amount: 1105.83 },
      { label: "Werbe-/Reisekosten", amount: 19.31 },
      { label: "Verschiedene Kosten", amount: 484.28 },
      { label: "Summe der Kosten", amount: 6983.73 },
      { label: "Vorsteuer", amount: 303.59 },
      { label: "Umsatzsteuer-Zahlung", amount: 1413.13 },
      { label: "Betriebsausgaben", amount: 8714.45 },
      { label: "Vorläufiges Ergebnis", amount: 252.90 }
    ],
  },
  {
    month: "2026-07",
    source: "Auswertung 3Q2026",
    issuedOn: "2026-11-17",
    form: "Einnahmen-Ausgaben-BWA",
    lines: [
      { label: "Erlöse aus betrieblicher Tätigkeit", amount: 13264.88 },
      { label: "Sonstige Erlöse", amount: 0.00 },
      { label: "Summe der Erlöse", amount: 13264.88 },
      { label: "Umsatzsteuer", amount: 1300.67 },
      { label: "Betriebseinnahmen", amount: 14565.55 },
      { label: "Material-/Wareneinkauf", amount: 5920.45 },
      { label: "Fremdleistungen", amount: 0.00 },
      { label: "Personalkosten", amount: 67.64 },
      { label: "Steuern, Versicherungen, Beiträge", amount: 0.00 },
      { label: "Fahrzeugkosten", amount: 792.99 },
      { label: "Werbe-/Reisekosten", amount: 17.76 },
      { label: "Verschiedene Kosten", amount: 366.83 },
      { label: "Summe der Kosten", amount: 7204.67 },
      { label: "Vorsteuer", amount: 274.63 },
      { label: "Umsatzsteuer-Zahlung", amount: 0.00 },
      { label: "Betriebsausgaben", amount: 7479.30 },
      { label: "Vorläufiges Ergebnis", amount: 7086.25 }
    ],
  },
  {
    month: "2026-08",
    source: "Auswertung 3Q2026",
    issuedOn: "2026-11-17",
    form: "Einnahmen-Ausgaben-BWA",
    lines: [
      { label: "Erlöse aus betrieblicher Tätigkeit", amount: 9839.24 },
      { label: "Sonstige Erlöse", amount: 0.00 },
      { label: "Summe der Erlöse", amount: 9839.24 },
      { label: "Umsatzsteuer", amount: 860.11 },
      { label: "Betriebseinnahmen", amount: 10699.35 },
      { label: "Material-/Wareneinkauf", amount: 4721.41 },
      { label: "Fremdleistungen", amount: 0.00 },
      { label: "Personalkosten", amount: 279.62 },
      { label: "Steuern, Versicherungen, Beiträge", amount: 0.00 },
      { label: "Fahrzeugkosten", amount: 811.60 },
      { label: "Werbe-/Reisekosten", amount: 12.14 },
      { label: "Verschiedene Kosten", amount: 899.47 },
      { label: "Summe der Kosten", amount: 6724.24 },
      { label: "Vorsteuer", amount: 332.57 },
      { label: "Umsatzsteuer-Zahlung", amount: 2102.14 },
      { label: "Betriebsausgaben", amount: 9258.95 },
      { label: "Vorläufiges Ergebnis", amount: 1440.40 }
    ],
  },
  {
    month: "2026-09",
    source: "Auswertung 3Q2026",
    issuedOn: "2026-11-17",
    form: "Einnahmen-Ausgaben-BWA",
    lines: [
      { label: "Erlöse aus betrieblicher Tätigkeit", amount: 8947.05 },
      { label: "Sonstige Erlöse", amount: 0.00 },
      { label: "Summe der Erlöse", amount: 8947.05 },
      { label: "Umsatzsteuer", amount: 626.27 },
      { label: "Betriebseinnahmen", amount: 10036.16 },
      { label: "Material-/Wareneinkauf", amount: 5462.44 },
      { label: "Fremdleistungen", amount: 0.00 },
      { label: "Personalkosten", amount: 67.64 },
      { label: "Steuern, Versicherungen, Beiträge", amount: 0.00 },
      { label: "Fahrzeugkosten", amount: 1111.08 },
      { label: "Werbe-/Reisekosten", amount: 37.56 },
      { label: "Verschiedene Kosten", amount: 2393.17 },
      { label: "Summe der Kosten", amount: 9149.89 },
      { label: "Vorsteuer", amount: 584.27 },
      { label: "Umsatzsteuer-Zahlung", amount: 0.00 },
      { label: "Betriebsausgaben", amount: 9734.16 },
      { label: "Vorläufiges Ergebnis", amount: 302.00 }
    ],
  }
]

export const TAX_NOTICES: TaxNotice[] = [
  {
    documentDate: "2026-08-31",
    month: "2026-08",
    taxYear: 2024,
    authority: "Finanzamt Aachen-Stadt",
    type: "Mitteilung Umsatzsteuer",
    amountEuro: -2227.52,
    status: "zugestimmt, Vorbehalt der Nachprüfung",
    note: "Erklärung eingegangen 20.08.2026. Umsatzsteuer −2.227,52 €, Verspätungszuschlag 100 € bleibt unverändert, insgesamt −2.127,52 €. Bereits erstattet 1.764,68 €, Restguthaben 462,84 €. Keine Zinsen, weil sie unter 10 € liegen.",
  },
  {
    documentDate: "2026-09-02",
    month: "2026-09",
    taxYear: 2024,
    authority: "Finanzamt Aachen-Stadt",
    type: "Bescheid Gewerbesteuermessbetrag",
    amountEuro: 0,
    status: "Messbetrag 0 €, Verspätungszuschlag 100 €",
    note: "Gewinn aus Gewerbebetrieb −28.455 €. Hinzurechnung für Rechte 65 €, Freibetrag 65 €, Gewerbeertrag −28.455 €. Erklärung eingegangen 20.08.2026, Frist war 30.04.2026, Zuschlag 4 × 25 €. Vortragsfähiger Gewerbeverlust 39.854 €. Die Gewerbesteuer setzt die Gemeinde Aachen fest.",
  },
  {
    documentDate: "2026-09-02",
    month: "2026-09",
    taxYear: 2024,
    authority: "Finanzamt Aachen-Stadt",
    type: "Bescheid Gewerbeverlust",
    amountEuro: 39854,
    status: "festgestellt zum 31.12.2024",
    note: "Vortrag aus dem Vorjahr 11.399 €, Verlust des Jahres 2024 28.455 €, vortragsfähiger Gewerbeverlust 39.854 €.",
  },
]

export function taxPicture(year: number) {
  const prefix = `${year}-`
  return {
    months: TAX_MONTHS.filter((item) => item.month.startsWith(prefix)),
    notices: TAX_NOTICES.filter((item) => item.documentDate.startsWith(prefix) || item.taxYear === year),
  }
}

export function papersHint(year: number, months: number, notices: number) {
  if (months === 0 && notices === 0) {
    return `Für ${year} liegen in diesen Unterlagen keine Werte. Monate: 2025 Oktober–Dezember, 2026 Januar–September. Bescheide: Steuerjahr 2024, Dokumente vom 31.08.2026 und 02.09.2026.`
  }
  if (months === 0) {
    return `Für ${year} gibt es keine Monatswerte aus den Quartalsauswertungen. ${notices} Bescheide gehören zum Steuerjahr 2024.`
  }
  if (notices === 0) {
    return `${months} Monate aus den Quartalsauswertungen. Die drei Finanzamt-Bescheide stehen bei 2024 und 2026.`
  }
  return `${months} Monate aus den Quartalsauswertungen und ${notices} Bescheide.`
}
