"use server"

import { KANBAN_COLUMNS, readKanbanColor, type KanbanColumnId } from "@/lib/kanban"
import { loadSharedKanban, updateSharedKanban } from "@/lib/kanban-file"
import { requireOfficeSession } from "@/lib/office-session"

function cleanId(value: unknown) {
  if (typeof value !== "string") return ""
  const id = value.trim()
  if (!id || id.length > 80) return ""
  return id
}

function cleanTitle(value: unknown) {
  if (typeof value !== "string") return ""
  return value.trim().slice(0, 2000)
}

function cleanColumn(value: unknown): KanbanColumnId | null {
  if (typeof value !== "string") return null
  const column = KANBAN_COLUMNS.find((item) => item.id === value)
  return column ? column.id : null
}

export async function addKanbanCard(id: string, title: string, color = "") {
  await requireOfficeSession()
  return updateSharedKanban({ kind: "add", id: cleanId(id), title: cleanTitle(title), color: readKanbanColor(color) })
}

export async function editKanbanCard(cardId: string, title: string, color = "") {
  await requireOfficeSession()
  return updateSharedKanban({ kind: "edit", cardId: cleanId(cardId), title: cleanTitle(title), color: readKanbanColor(color) })
}

export async function moveKanbanCard(cardId: string, to: string, index: number) {
  await requireOfficeSession()
  const column = cleanColumn(to)
  const at = Number.isFinite(index) ? Math.max(0, Math.floor(index)) : 0
  if (!column) {
    return { ok: true as const, board: await loadSharedKanban() }
  }
  return updateSharedKanban({ kind: "move", cardId: cleanId(cardId), to: column, index: at })
}
