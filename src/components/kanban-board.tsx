"use client"

import { useEffect, useRef, useState, useTransition } from "react"

import { addKanbanCard, editKanbanCard, moveKanbanCard } from "@/app/(dashboard)/kanban/actions"
import { buttonVariants } from "@/components/ui/button"
import {
  KANBAN_COLORS,
  KANBAN_COLUMNS,
  addCard,
  editCard,
  emptyBoard,
  formatDoneAt,
  moveCard,
  parseBoard,
  type KanbanBoard,
  type KanbanColor,
  type KanbanColumnId,
  type KanbanSave,
} from "@/lib/kanban"
import { cn } from "cn"

const REFRESH_MS = 1500

export function KanbanBoard() {
  const [board, setBoard] = useState<KanbanBoard>(emptyBoard)
  const [ready, setReady] = useState(false)
  const [title, setTitle] = useState("")
  const [color, setColor] = useState<KanbanColor | "">("")
  const [editing, setEditing] = useState<string | null>(null)
  const [editTitle, setEditTitle] = useState("")
  const [editColor, setEditColor] = useState<KanbanColor | "">("")
  const [dragging, setDragging] = useState<string | null>(null)
  const [error, setError] = useState("")
  const [pending, startTransition] = useTransition()
  const dragRef = useRef<string | null>(null)
  const saveRef = useRef(false)

  useEffect(() => {
    let stopped = false
    startTransition(async () => {
      try {
        const next = await fetchBoard()
        if (!stopped) {
          if (!next) setError("Не удалось открыть общий список.")
          setBoard(next ?? emptyBoard())
          setReady(true)
        }
      } catch {
        if (!stopped) {
          setError("Не удалось открыть общий список.")
          setReady(true)
        }
      }
    })
    return () => {
      stopped = true
    }
  }, [])

  useEffect(() => {
    if (!ready) return
    let stopped = false
    async function pull() {
      if (dragRef.current || saveRef.current || document.hidden) return
      const next = await fetchBoard()
      if (stopped || dragRef.current || saveRef.current || !next) return
      setBoard(next)
    }
    const timer = window.setInterval(() => {
      void pull()
    }, REFRESH_MS)
    function onVisible() {
      if (!document.hidden) void pull()
    }
    document.addEventListener("visibilitychange", onVisible)
    return () => {
      stopped = true
      window.clearInterval(timer)
      document.removeEventListener("visibilitychange", onVisible)
    }
  }, [ready])

  function commit(optimistic: KanbanBoard, run: () => Promise<KanbanSave>) {
    setBoard(optimistic)
    setError("")
    saveRef.current = true
    startTransition(async () => {
      try {
        const saved = await run()
        setBoard(saved.board)
        if (!saved.ok) setError("Не удалось сохранить на сервере.")
      } catch {
        setError("Не удалось сохранить на сервере.")
        const next = await fetchBoard()
        if (next) setBoard(next)
      } finally {
        saveRef.current = false
      }
    })
  }

  function createCard() {
    const text = title.trim()
    if (!text || !ready) return
    const id = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Date.now())
    setTitle("")
    setColor("")
    commit(addCard(board, text, id, color), () => addKanbanCard(id, text, color))
  }

  function startEdit(cardId: string, cardTitle: string, cardColor: KanbanColor | "") {
    setEditing(cardId)
    setEditTitle(cardTitle)
    setEditColor(cardColor)
  }

  function saveEdit() {
    if (!editing) return
    const text = editTitle.trim()
    if (!text) return
    const cardId = editing
    setEditing(null)
    commit(editCard(board, cardId, text, editColor), () => editKanbanCard(cardId, text, editColor))
  }

  function dropOn(event: React.DragEvent, column: KanbanColumnId, index: number) {
    const cardId = event.dataTransfer.getData("text/plain") || dragRef.current
    dragRef.current = null
    setDragging(null)
    if (!cardId) return
    commit(moveCard(board, cardId, column, index), () => moveKanbanCard(cardId, column, index))
  }

  return (
    <div className="flex flex-col gap-4">
      <form
        className="flex flex-col gap-2 sm:flex-row"
        onSubmit={(event) => {
          event.preventDefault()
          createCard()
        }}
      >
        <input
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="Новая задача"
          className="h-11 min-w-0 flex-1 rounded-xl border bg-card px-3 text-base"
        />
        <button type="submit" disabled={!ready || pending} className={cn(buttonVariants(), "h-11 px-4")}>
          Добавить
        </button>
      </form>
      <ColorChoice value={color} onChange={setColor} />
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <div className="grid gap-3 lg:grid-cols-4">
        {KANBAN_COLUMNS.map((column) => (
          <section
            key={column.id}
            className="flex min-h-80 flex-col gap-2 rounded-2xl bg-muted/60 p-3 ring-1 ring-foreground/10"
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault()
              dropOn(event, column.id, board[column.id].length)
            }}
          >
            <header className="flex items-center justify-between px-1">
              <h2 className="text-sm font-semibold">{column.title}</h2>
              <span className="text-xs tabular-nums text-muted-foreground">{board[column.id].length}</span>
            </header>
            <div className="flex flex-1 flex-col gap-2">
              {board[column.id].map((card, index) => (
                <article
                  key={card.id}
                  draggable
                  onDragStart={(event) => {
                    event.dataTransfer.setData("text/plain", card.id)
                    event.dataTransfer.effectAllowed = "move"
                    dragRef.current = card.id
                    setDragging(card.id)
                  }}
                  onDragEnd={() => {
                    setDragging(null)
                    window.setTimeout(() => {
                      dragRef.current = null
                    }, 0)
                  }}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={(event) => {
                    event.preventDefault()
                    event.stopPropagation()
                    dropOn(event, column.id, index)
                  }}
                  className={cn(
                    "cursor-grab whitespace-pre-wrap rounded-xl px-3 py-3 text-sm shadow-sm ring-1 active:cursor-grabbing",
                    cardTone(card.color),
                    dragging === card.id && "opacity-50",
                  )}
                >
                  {editing === card.id ? (
                    <form
                      className="flex flex-col gap-2"
                      onSubmit={(event) => {
                        event.preventDefault()
                        saveEdit()
                      }}
                      onPointerDown={(event) => event.stopPropagation()}
                    >
                      <input
                        value={editTitle}
                        onChange={(event) => setEditTitle(event.target.value)}
                        className="h-10 rounded-lg border bg-card px-2 text-sm"
                      />
                      <ColorChoice value={editColor} onChange={setEditColor} />
                      <button type="submit" className={cn(buttonVariants(), "h-9 px-3")}>
                        Сохранить
                      </button>
                    </form>
                  ) : (
                    <>
                      {card.title}
                      {card.color ? <p className="mt-1 text-xs">{colorTitle(card.color)}</p> : null}
                      <button
                        type="button"
                        className="mt-2 text-xs underline"
                        onPointerDown={(event) => event.stopPropagation()}
                        onClick={() => startEdit(card.id, card.title, card.color ?? "")}
                      >
                        Изменить
                      </button>
                    </>
                  )}
                  {column.id === "done" && card.doneAt ? (
                    <time dateTime={card.doneAt} className="mt-1 block text-xs tabular-nums text-muted-foreground">
                      {formatDoneAt(card.doneAt)}
                    </time>
                  ) : null}
                </article>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  )
}

function colorTitle(color: KanbanColor) {
  return KANBAN_COLORS.find((item) => item.id === color)?.title ?? ""
}

function cardTone(color: KanbanColor | undefined) {
  if (color === "red") return "bg-red-100 ring-red-300"
  if (color === "green") return "bg-green-100 ring-green-300"
  if (color === "yellow") return "bg-yellow-100 ring-yellow-300"
  if (color === "violet") return "bg-violet-100 ring-violet-300"
  return "bg-card ring-foreground/10"
}

function ColorChoice({
  value,
  onChange,
}: {
  value: KanbanColor | ""
  onChange: (color: KanbanColor | "") => void
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {KANBAN_COLORS.map((item) => (
        <button
          key={item.id}
          type="button"
          onClick={() => onChange(value === item.id ? "" : item.id)}
          className={cn(
            "rounded-full px-3 py-1 text-xs ring-1",
            item.id === "red" && "bg-red-100 ring-red-300",
            item.id === "green" && "bg-green-100 ring-green-300",
            item.id === "yellow" && "bg-yellow-100 ring-yellow-300",
            item.id === "violet" && "bg-violet-100 ring-violet-300",
            value === item.id && "font-semibold ring-2",
          )}
        >
          {item.title}
        </button>
      ))}
    </div>
  )
}

async function fetchBoard() {
  try {
    const response = await fetch("/kanban/board", { cache: "no-store" })
    if (!response.ok) return null
    return parseBoard(await response.json())
  } catch {
    return null
  }
}
