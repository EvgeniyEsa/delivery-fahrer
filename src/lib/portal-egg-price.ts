const EGG_UNIT_PRICE = 0.45

export function portalEggUnitPrice(name: string) {
  const key = name.trim().toLocaleLowerCase("de-DE")
  if (key === "weisse eier" || key === "weiße eier" || key === "braune eier") return EGG_UNIT_PRICE
  return null
}
