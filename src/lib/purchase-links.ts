export const PURCHASE_KINDS = [
  { id: "korobki", title: "Коробки" },
  { id: "licenziya", title: "Лицензия" },
  { id: "upakovka", title: "Упаковка" },
  { id: "dostavka", title: "Доставка" },
  { id: "prochee", title: "Прочее" },
] as const

export type PurchaseKind = (typeof PURCHASE_KINDS)[number]["id"]

export type PurchaseLink = {
  id: string
  title: string
  kind: PurchaseKind
  shop: string
  url: string
  note: string
}

export type PurchaseLinkBook = {
  links: PurchaseLink[]
}

const KNOWN_LINKS: PurchaseLink[] = [
  {
    id: "shop-karton-eu",
    title: "Магазин коробок и упаковки",
    kind: "korobki",
    shop: "karton.eu",
    url: "https://www.karton.eu/",
    note: "Здесь уже брали складные коробки DHL Kleinpaket и маты из гофрокартона.",
  },
  {
    id: "box-342",
    title: "Коробка 342×240×74, DHL Kleinpaket",
    kind: "korobki",
    shop: "karton.eu",
    url: "https://www.karton.eu/342x240x74-mm-Faltschachtel-DHL-Kleinpaket",
    note: "Закупка 21.10.2026, 200 шт.",
  },
  {
    id: "box-215",
    title: "Коробка 215×155×74, DHL Kleinpaket",
    kind: "korobki",
    shop: "karton.eu",
    url: "https://www.karton.eu/215x155x74-mm-Faltschachtel-DHL-Kleinpaket",
    note: "Закупка 21.10.2026, 100 шт.",
  },
  {
    id: "box-305",
    title: "Коробка 305×215×74, DHL Kleinpaket",
    kind: "korobki",
    shop: "karton.eu",
    url: "https://www.karton.eu/305x215x74-mm-Faltschachtel-DHL-Kleinpaket",
    note: "Этот размер есть в листе упаковки Printen.",
  },
  {
    id: "mats-13kg",
    title: "Маты из гофрокартона, 13 кг",
    kind: "upakovka",
    shop: "karton.eu",
    url: "https://www.karton.eu/polstermatten-aus-wellpappe",
    note: "Закупка 21.10.2026, 150 шт.",
  },
  {
    id: "lizenzero",
    title: "Лицензия на упаковку",
    kind: "licenziya",
    shop: "Lizenzero",
    url: "https://www.lizenzero.de/",
    note: "Счёт Lizenzero на 2027 год, 46,41 €.",
  },
  {
    id: "lucid",
    title: "Регистр упаковки LUCID",
    kind: "licenziya",
    shop: "LUCID",
    url: "https://lucid.verpackungsregister.org/",
    note: "Сюда сдают количества упаковки после лицензии.",
  },
  {
    id: "amazon-shop",
    title: "Amazon.de",
    kind: "upakovka",
    shop: "Amazon",
    url: "https://www.amazon.de/",
    note: "Здесь брали скотч и диспенсер.",
  },
  {
    id: "amazon-tape",
    title: "Amazon Basics, прозрачный скотч, 12 рулонов",
    kind: "upakovka",
    shop: "Amazon",
    url: "https://www.amazon.de/dp/B08D4K9DLM",
    note: "Закупка 27.10.2026, 17,09 €.",
  },
  {
    id: "amazon-tesa",
    title: "tesapack Strong, диспенсер и коричневый скотч",
    kind: "upakovka",
    shop: "Amazon",
    url: "https://www.amazon.de/dp/B006TE6ITS",
    note: "Закупка 27.10.2026.",
  },
  {
    id: "dhl",
    title: "DHL для бизнеса",
    kind: "dostavka",
    shop: "DHL",
    url: "https://www.dhl.de/",
    note: "Отправка посылок Printen.",
  },
]

export function emptyPurchaseLinks(): PurchaseLinkBook {
  return { links: [] }
}

export function seedKnownPurchaseLinks(book: PurchaseLinkBook): PurchaseLinkBook {
  let next = book
  for (const link of KNOWN_LINKS) {
    if (next.links.some((item) => item.id === link.id)) continue
    next = addPurchaseLink(next, link)
  }
  return next
}

export function addPurchaseLink(
  book: PurchaseLinkBook,
  input: {
    id: string
    title: string
    kind: PurchaseKind
    shop: string
    url: string
    note: string
  },
): PurchaseLinkBook {
  const link = cleanLink(input)
  if (!link) return book
  const rest = book.links.filter((item) => item.id !== link.id)
  return { links: [...rest, link].sort(byKindThenTitle) }
}

export function updatePurchaseLink(
  book: PurchaseLinkBook,
  id: string,
  patch: Partial<Pick<PurchaseLink, "title" | "kind" | "shop" | "url" | "note">>,
): PurchaseLinkBook {
  const current = book.links.find((item) => item.id === id.trim())
  if (!current) return book
  const next = cleanLink({ ...current, ...patch, id: current.id })
  if (!next) return book
  return {
    links: book.links.map((item) => (item.id === current.id ? next : item)).sort(byKindThenTitle),
  }
}

export function removePurchaseLink(book: PurchaseLinkBook, id: string): PurchaseLinkBook {
  const key = id.trim()
  if (!key) return book
  return { links: book.links.filter((item) => item.id !== key) }
}

export function parsePurchaseLinks(value: unknown): PurchaseLinkBook {
  if (!value || typeof value !== "object") return emptyPurchaseLinks()
  const rows = (value as { links?: unknown }).links
  if (!Array.isArray(rows)) return emptyPurchaseLinks()
  const links = rows.flatMap((row) => {
    if (!row || typeof row !== "object") return []
    const item = row as Record<string, unknown>
    const link = cleanLink({
      id: typeof item.id === "string" ? item.id : "",
      title: typeof item.title === "string" ? item.title : "",
      kind: readKind(item.kind),
      shop: typeof item.shop === "string" ? item.shop : "",
      url: typeof item.url === "string" ? item.url : "",
      note: typeof item.note === "string" ? item.note : "",
    })
    return link ? [link] : []
  })
  return { links: links.sort(byKindThenTitle) }
}

export function purchaseKindTitle(kind: PurchaseKind) {
  return PURCHASE_KINDS.find((item) => item.id === kind)?.title ?? "Прочее"
}

function cleanLink(input: {
  id: string
  title: string
  kind: PurchaseKind | ""
  shop: string
  url: string
  note: string
}): PurchaseLink | null {
  const id = input.id.trim()
  const title = input.title.trim()
  const shop = input.shop.trim()
  const url = cleanUrl(input.url)
  if (!id || !title || !shop || !url || !readKind(input.kind)) return null
  return {
    id,
    title,
    kind: input.kind as PurchaseKind,
    shop,
    url,
    note: input.note.trim(),
  }
}

function cleanUrl(value: string) {
  const raw = value.trim()
  if (!raw) return ""
  try {
    const parsed = new URL(raw)
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return ""
    parsed.search = ""
    parsed.hash = ""
    return parsed.toString()
  } catch {
    return ""
  }
}

function readKind(value: unknown): PurchaseKind | "" {
  return PURCHASE_KINDS.some((item) => item.id === value) ? (value as PurchaseKind) : ""
}

function byKindThenTitle(left: PurchaseLink, right: PurchaseLink) {
  return left.kind.localeCompare(right.kind) || left.title.localeCompare(right.title, "ru")
}
