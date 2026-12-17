"use client"

import { useEffect, useRef, useState, useTransition } from "react"

import { addKanbanCard, moveKanbanCard } from "@/app/(dashboard)/kanban/actions"
import { buttonVariants } from "@/components/ui/button"
import {
  KANBAN_COLUMNS,
  addCard,
  emptyBoard,
  moveCard,
  parseBoard,
  type KanbanBoard,
  type KanbanColumnId,
  type KanbanSave,
} from "@/lib/kanban"
import { cn } from "cn"

const REFRESH_MS = 1500

export function KanbanBoard() {
  const [board, setBoard] = useState<KanbanBoard>(emptyBoard)
  const [ready, setReady] = useState(false)
  const [title, setTitle] = useState("")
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
    commit(addCard(board, text, id), () => addKanbanCard(id, text))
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
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <div className="grid gap-3 lg:grid-cols-3">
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
                    "cursor-grab rounded-xl bg-card px-3 py-3 text-sm shadow-sm ring-1 ring-foreground/10 active:cursor-grabbing",
                    dragging === card.id && "opacity-50",
                  )}
                >
                  {card.title}
                </article>
              ))}
            </div>
          </section>
        ))}
      </div>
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
