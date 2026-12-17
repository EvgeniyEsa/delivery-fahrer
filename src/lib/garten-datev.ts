// DATEV bookings whose text names Gartenarbeit, Gartenlohn or Gartenflüsterer.
// Names, account numbers and bank details stay out of the report.
const wages: Array<[string, number]> = [
  ["2025-03-20", 500],
  ["2025-03-31", 300],
  ["2025-04-01", 127.64],
  ["2025-04-30", 800],
  ["2025-05-05", 99.75],
  ["2025-05-30", 500],
  ["2025-06-04", 413.7],
  ["2025-06-30", 500],
  ["2025-07-02", 270.5],
  ["2025-08-04", 990.38],
  ["2025-09-02", 589.62],
  ["2025-09-04", 500],
  ["2026-01-05", 1215.29],
  ["2026-02-27", 1111.28],
  ["2026-04-01", 2441.88],
  ["2026-05-04", 2034.9],
  ["2026-07-03", 1554.44],
  ["2026-07-30", 2136.65],
  ["2026-08-31", 1699.37],
]

const ownPay: Array<[string, number]> = [
  ["2026-01-05", 900],
  ["2026-02-27", 1100],
  ["2026-04-02", 2000],
]

export const GARTEN_DATEV = [
  ...wages.map(([sort, amount]) => ({ kind: "expense" as const, sort, party: "Löhne Gartenflüsterer", amount })),
  ...ownPay.map(([sort, amount]) => ({ kind: "expense" as const, sort, party: "Gartenlohn", amount })),
]
