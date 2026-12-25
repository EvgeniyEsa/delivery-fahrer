export const AUSZUG_JUMP_ATTR = "data-auszug-jump-target"
export const AUSZUG_JUMP_EVENT = "auszug-jump-target"
export const COMMERZBANK_PAYMENT_NOTICE = "Оплата была через Коммерцбанк"

export function auszugJumpShowsCommerzbankNotice(input: {
  bank?: string
  column?: string
  lineVisible: boolean
}) {
  if (input.bank !== "commerzbank") return false
  if (input.column && input.column !== "lieferung") return true
  return !input.lineVisible
}

const targets: Record<string, string> = {
  lieferung: "",
  garten: "",
  printen: "",
}

let activeColumn = "lieferung"

export function auszugJumpLineId(input: {
  savedLineId?: string
  centerMatch?: { status: string; lineId: string } | null
}) {
  if (input.savedLineId) return input.savedLineId
  if (input.centerMatch?.status === "matched" && input.centerMatch.lineId) return input.centerMatch.lineId
  return ""
}

export function auszugListTopSelector(column: string) {
  return `[data-auszug-list="${column.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"]`
}

export function readAuszugJumpColumn() {
  return activeColumn
}

export function setAuszugJumpColumn(column: string) {
  if (!column) return
  activeColumn = column
  publishAuszugJumpTarget()
}

export function rememberAuszugJumpTarget(lineId: string, column = activeColumn) {
  if (!lineId) return
  targets[column] = lineId
  if (column === activeColumn) publishAuszugJumpTarget()
}

export function readAuszugJumpTarget() {
  if (typeof document === "undefined") return targets[activeColumn] ?? ""
  return document.documentElement.getAttribute(AUSZUG_JUMP_ATTR) || targets[activeColumn] || ""
}

function publishAuszugJumpTarget() {
  if (typeof document === "undefined") return
  const lineId = targets[activeColumn] ?? ""
  if (lineId) document.documentElement.setAttribute(AUSZUG_JUMP_ATTR, lineId)
  else document.documentElement.removeAttribute(AUSZUG_JUMP_ATTR)
  window.dispatchEvent(new Event(AUSZUG_JUMP_EVENT))
}
