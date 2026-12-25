import { AUSZUG_CATEGORY_LABELS, type AuszugCategory } from "./finance-auszug.ts"

export const AUSZUG_CATEGORY_HELP: Array<{ id: AuszugCategory; label: string; text: string }> = [
  { id: "", label: AUSZUG_CATEGORY_LABELS[""], text: "Sonstiges, ohne besondere Kategorie." },
  { id: "investment", label: AUSZUG_CATEGORY_LABELS.investment, text: "Einlage oder Investition, keine Betriebseinnahme." },
  { id: "private", label: AUSZUG_CATEGORY_LABELS.private, text: "Private Ausgabe, die nicht zum Betrieb gehört." },
  { id: "printen", label: AUSZUG_CATEGORY_LABELS.printen, text: "Ausgabe für Printen." },
  { id: "broetli", label: AUSZUG_CATEGORY_LABELS.broetli, text: "Ausgabe für die Lieferung von Brötli-Brötchen an Kunden." },
  { id: "software", label: AUSZUG_CATEGORY_LABELS.software, text: "Ausgabe für Software." },
  { id: "betriebsausgabe", label: AUSZUG_CATEGORY_LABELS.betriebsausgabe, text: "Gewöhnliche betriebliche Ausgabe." },
  { id: "storno", label: AUSZUG_CATEGORY_LABELS.storno, text: "Rückbuchung oder Rückerstattung." },
]
