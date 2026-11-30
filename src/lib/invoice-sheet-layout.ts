const PAGE_MM = 272

export function pinInvoiceSheet(article: HTMLElement) {
  const block = article.querySelector("[data-invoice-footer]")
  const footer = block?.querySelector("footer")
  const spacer = block?.querySelector("[data-invoice-spacer]")
  if (
    !article.isConnected ||
    !(block instanceof HTMLElement) ||
    !(footer instanceof HTMLElement) ||
    !(spacer instanceof HTMLElement)
  ) {
    return () => {}
  }

  const previousArticle = article.getAttribute("style")
  const previousBlock = block.getAttribute("style")
  const previousSpacer = spacer.getAttribute("style")
  const previousFooter = footer.getAttribute("style")

  article.style.boxSizing = "border-box"
  article.style.width = "190mm"
  article.style.maxWidth = "none"
  article.style.paddingBottom = "0px"
  void article.offsetHeight

  const pageHeight = (PAGE_MM / 25.4) * 96
  const footerHeight = footer.getBoundingClientRect().height
  const contentHeight = Math.max(0, article.scrollHeight - block.getBoundingClientRect().height)
  const onePage = contentHeight > 0 && footerHeight > 0 && contentHeight + footerHeight <= pageHeight
  const remainder = contentHeight % pageHeight
  const room = remainder === 0 ? 0 : pageHeight - remainder
  const fits = onePage || (remainder !== 0 && room >= footerHeight)
  const gap = onePage ? pageHeight - contentHeight - footerHeight : room - footerHeight

  if (contentHeight <= 0 || footerHeight <= 0) {
    return () => {
      restore(article, previousArticle)
      restore(block, previousBlock)
      restore(spacer, previousSpacer)
      restore(footer, previousFooter)
    }
  }

  if (fits) {
    spacer.style.height = `${Math.round(Math.max(0, gap))}px`
  } else {
    spacer.style.height = "0px"
    block.style.breakBefore = "page"
    block.style.pageBreakBefore = "always"
    block.style.boxSizing = "border-box"
    block.style.minHeight = `${PAGE_MM}mm`
    block.style.display = "flex"
    block.style.flexDirection = "column"
    block.style.justifyContent = "flex-end"
  }
  footer.style.breakInside = "avoid"
  footer.style.pageBreakInside = "avoid"

  return () => {
    restore(article, previousArticle)
    restore(block, previousBlock)
    restore(spacer, previousSpacer)
    restore(footer, previousFooter)
  }
}

function restore(element: HTMLElement, previous: string | null) {
  if (previous == null) element.removeAttribute("style")
  else element.setAttribute("style", previous)
}
