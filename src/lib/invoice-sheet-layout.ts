const PAGE_HEIGHT = Math.floor(((297 - 20) * 96) / 25.4) - 4

export function pinInvoiceSheet(article: HTMLElement) {
  const block = article.querySelector("[data-invoice-footer]")
  const footer = block?.querySelector("footer")
  const spacer = block?.querySelector("[data-invoice-spacer]")
  if (!(block instanceof HTMLElement) || !(footer instanceof HTMLElement) || !(spacer instanceof HTMLElement)) {
    return () => {}
  }

  const previousArticle = article.getAttribute("style")
  const previousSpacer = spacer.getAttribute("style")
  const previousFooter = footer.getAttribute("style")

  article.style.boxSizing = "border-box"
  article.style.width = "190mm"
  article.style.maxWidth = "none"
  article.style.paddingBottom = "0px"
  const footerHeight = footer.getBoundingClientRect().height
  const contentHeight = Math.max(0, article.scrollHeight - block.getBoundingClientRect().height)
  const remainder = contentHeight % PAGE_HEIGHT
  const room = remainder === 0 ? 0 : PAGE_HEIGHT - remainder
  const spacerHeight = room >= footerHeight ? room - footerHeight : room + PAGE_HEIGHT - footerHeight

  article.style.width = ""
  article.style.maxWidth = ""
  spacer.style.height = `${Math.max(0, Math.round(spacerHeight))}px`
  footer.style.breakInside = "avoid"
  footer.style.pageBreakInside = "avoid"

  return () => {
    if (previousArticle == null) article.removeAttribute("style")
    else article.setAttribute("style", previousArticle)
    if (previousSpacer == null) spacer.removeAttribute("style")
    else spacer.setAttribute("style", previousSpacer)
    if (previousFooter == null) footer.removeAttribute("style")
    else footer.setAttribute("style", previousFooter)
  }
}
