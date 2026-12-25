const KOCKARTZ_GROUPS = ["Brötchen", "Croissant", "Brot", "Baguette", "Fladen"]
const MOSS_GROUPS = [
  "Brötchen",
  "Süß Brötchen",
  "Croissant",
  "Brot",
  "Baguette",
  "Fladen",
  "Snack",
  "Süß",
  "Kuchen",
  "Sets",
]
const HEIDBUECHEL_GROUPS = [
  ...MOSS_GROUPS.slice(0, MOSS_GROUPS.indexOf("Süß") + 1),
  "Gebäck",
  ...MOSS_GROUPS.slice(MOSS_GROUPS.indexOf("Süß") + 1),
  "Eier",
  "Blumen",
]

export function portalGroupOrder(group: string, bakery: string) {
  const groups = bakery === "Kockartz" ? KOCKARTZ_GROUPS : bakery === "Moss" ? MOSS_GROUPS : HEIDBUECHEL_GROUPS
  const index = groups.indexOf(group)
  return index === -1 ? groups.length : index
}
