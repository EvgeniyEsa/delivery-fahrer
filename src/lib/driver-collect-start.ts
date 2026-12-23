export function collectGoodsOpen(input: { collecting: boolean; cardOpen: boolean }) {
  return input.collecting && input.cardOpen
}

export function collectWarenHidden(input: { collecting: boolean }) {
  return input.collecting
}

export function collectBakeryStart(input: { bakery: string; firstCustomerId: string | null }) {
  const firstCustomerId = input.firstCustomerId?.trim() ?? ""
  if (firstCustomerId) {
    return {
      openId: firstCustomerId,
      openBakery: "",
      expandGoods: true as const,
      hideWaren: true as const,
      scroll: true as const,
      collapseOthers: true as const,
    }
  }
  return {
    openId: "",
    openBakery: input.bakery,
    expandGoods: false as const,
    hideWaren: true as const,
    scroll: true as const,
    collapseOthers: true as const,
  }
}
