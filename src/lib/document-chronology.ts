export type ChronologyDocument = {
  date: string
  type: string
  authority: string
  year: number
  amountEuro: number
  status: string
  note: string
}

export const documentChronology: ChronologyDocument[] = [
  {
    date: "2023-08-11",
    type: "Mitgliedsbeitrag",
    authority: "IHK Aachen",
    year: 2023,
    amountEuro: 40,
    status: "Zahlung 14.09.2023",
    note: "Soll 40 €, fällig 13.09.2023",
  },
  {
    date: "2025-04-13",
    type: "Beitragsbescheid",
    authority: "BG Verkehr",
    year: 2024,
    amountEuro: 835.75,
    status: "Fälligkeit nicht auf Seite 1",
    note: "Unternehmerversicherung 685,69 € und Arbeitnehmerversicherung 150,06 €, Seite 1 von 4",
  },
  {
    date: "2025-12-17",
    type: "Bescheid Gewerbesteuermessbetrag",
    authority: "Finanzamt Aachen-Stadt",
    year: 2023,
    amountEuro: 0,
    status: "keine Zahlung",
    note: "Gewinn −4.283 €, vortragsfähiger Gewerbeverlust 11.399 €",
  },
  {
    date: "2026-02-09",
    type: "Erinnerung Lohnsteuer-Anmeldung",
    authority: "Finanzamt Aachen-Stadt",
    year: 2025,
    amountEuro: 0,
    status: "nicht eingegangen, Frist war 12.01.2026",
    note: "Lohnsteuer Kalenderjahr 2025. Keine Summe und kein festgesetzter Zuschlag. Verspätungszuschlag oder Zwangsgeld bleiben möglich. Eingang bei Willems 11.02.2026.",
  },
  {
    date: "2026-11-30",
    type: "Verspätungszuschlag Umsatzsteuer",
    authority: "Finanzamt Aachen-Stadt",
    year: 2026,
    amountEuro: 35,
    status: "fällig 11.12.2026",
    note: "Umsatzsteuer 3. Quartal 2026, Erklärung eingegangen 17.11.2026",
  },
]

export function appendChronology(rows: ChronologyDocument[], next: ChronologyDocument) {
  return [...rows, next].sort((left, right) => left.date.localeCompare(right.date) || left.type.localeCompare(right.type))
}
