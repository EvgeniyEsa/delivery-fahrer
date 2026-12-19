const NAME_ALIASES: Record<string, string> = {
  "bio broetchen": "biobroetchen",
  bergsteiger: "bergsteiger broetchen",
  "broetchenset 10er": "broetchen set 10er",
  "broetchenset 6er": "broetchen set 6er",
  laugenecken: "laugenecke",
  "kaeseroetchen gebacken": "kaesebroetchen gebacken",
  "suesse broetchen": "suesses broetchen",
  "halbes oberlaender geschnitten": "oberlaender 500g",
  "oberlaender 500g geschnitten": "oberlaender 500g",
  "oberlander 500g geschnitten": "oberlaender 500g",
}

export function normalizeCatalogName(value: string) {
  return value
    .trim()
    .toLocaleLowerCase("de-DE")
    .replaceAll("ß", "ss")
    .replaceAll("ä", "ae")
    .replaceAll("ö", "oe")
    .replaceAll("ü", "ue")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

const NAMED_BAKERY: Record<string, "Heidbüchel" | "Moss" | "Kockartz"> = {
  "suesse weck mit rosinen": "Heidbüchel",
  "weck mit rosinen": "Heidbüchel",
  "weck mit rosinen 500g": "Heidbüchel",
}

export function namedCatalogBakery(name: string) {
  const key = catalogNameKey(name)
  return NAMED_BAKERY[key] ?? NAMED_BAKERY[normalizeCatalogName(name)] ?? ""
}

export function catalogNameKey(name: string) {
  const normalized = normalizeCatalogName(name)
  const aliased = NAME_ALIASES[normalized] ?? normalized
  if (aliased !== normalized) return aliased
  const unsliced = normalized.replace(/\bgeschnitten\b/g, " ").replace(/\s+/g, " ").trim()
  return NAME_ALIASES[unsliced] ?? unsliced
}

/** Full catalog name first, then the alias key used for known sliced loaves. */
export function catalogLookupKeys(name: string) {
  const full = normalizeCatalogName(name)
  const keyed = catalogNameKey(name)
  if (!full) return keyed ? [keyed] : []
  if (!keyed || keyed === full) return [full]
  return [full, keyed]
}
