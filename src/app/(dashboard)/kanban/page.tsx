import type { Metadata } from "next"

import { KanbanBoard } from "@/components/kanban-board"

export const metadata: Metadata = {
  title: "Доска",
}

export default function KanbanPage() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Доска</h1>
        <p className="max-w-3xl text-sm text-muted-foreground">
          Перетащите карточку мышью в другую колонку. Список общий для телефона и компьютера.
        </p>
      </div>
      <KanbanBoard />
    </div>
  )
}
