export const KANBAN_COLUMNS = [
  { id: "todo", title: "Todo" },
  { id: "progress", title: "In Progress" },
  { id: "done", title: "Done" },
] as const

export type KanbanColumnId = (typeof KANBAN_COLUMNS)[number]["id"]

export type KanbanCard = {
  id: string
  title: string
}

export type KanbanBoard = Record<KanbanColumnId, KanbanCard[]>

export function emptyBoard(): KanbanBoard {
  return { todo: [], progress: [], done: [] }
}

export function addCard(board: KanbanBoard, title: string, id: string): KanbanBoard {
  const text = title.trim()
  if (!text || !id) return board
  return { ...board, todo: [...board.todo, { id, title: text }] }
}

export function moveCard(board: KanbanBoard, cardId: string, to: KanbanColumnId, index: number): KanbanBoard {
  let card: KanbanCard | null = null
  const next = emptyBoard()
  for (const column of KANBAN_COLUMNS) {
    for (const item of board[column.id]) {
      if (item.id === cardId) card = item
      else next[column.id].push(item)
    }
  }
  if (!card) return board
  const dest = next[to]
  const at = Math.max(0, Math.min(index, dest.length))
  dest.splice(at, 0, card)
  return next
}

export function parseBoard(value: unknown): KanbanBoard {
  const board = emptyBoard()
  if (!value || typeof value !== "object") return board
  const record = value as Record<string, unknown>
  const seen = new Set<string>()
  for (const column of KANBAN_COLUMNS) {
    const rows = record[column.id]
    if (!Array.isArray(rows)) continue
    for (const row of rows) {
      if (!row || typeof row !== "object") continue
      const item = row as Record<string, unknown>
      const id = typeof item.id === "string" ? item.id.trim() : ""
      const title = typeof item.title === "string" ? item.title.trim() : ""
      if (!id || !title || seen.has(id)) continue
      seen.add(id)
      board[column.id].push({ id, title })
    }
  }
  return board
}

export function mergeBoards(server: KanbanBoard, extra: KanbanBoard): KanbanBoard {
  const seen = new Set<string>()
  for (const column of KANBAN_COLUMNS) {
    for (const card of server[column.id]) seen.add(card.id)
  }
  let changed = false
  const next = emptyBoard()
  for (const column of KANBAN_COLUMNS) {
    next[column.id] = [...server[column.id]]
    for (const card of extra[column.id]) {
      if (seen.has(card.id)) continue
      seen.add(card.id)
      next[column.id].push(card)
      changed = true
    }
  }
  return changed ? next : server
}

export type KanbanChange =
  | { kind: "add"; id: string; title: string }
  | { kind: "move"; cardId: string; to: KanbanColumnId; index: number }
  | { kind: "adopt"; board: unknown }

export type KanbanTextStore = {
  read(): Promise<string | null>
  write(body: string): Promise<boolean>
}

export type KanbanSave = {
  ok: boolean
  board: KanbanBoard
}

const SAVE_ATTEMPTS = 5

export function createKanbanPersistence(store: KanbanTextStore) {
  let queue: Promise<void> = Promise.resolve()
  return {
    load(): Promise<KanbanBoard> {
      return readBoard(store)
    },
    update(change: KanbanChange): Promise<KanbanSave> {
      const run = queue.then(() => writeChange(store, change))
      queue = run.then(
        () => undefined,
        () => undefined,
      )
      return run
    },
  }
}

async function readBoard(store: KanbanTextStore): Promise<KanbanBoard> {
  try {
    const text = await store.read()
    if (!text || !text.trim()) return emptyBoard()
    return parseBoard(JSON.parse(text))
  } catch {
    return emptyBoard()
  }
}

function applyChange(board: KanbanBoard, change: KanbanChange): KanbanBoard {
  if (change.kind === "add") return addCard(board, change.title, change.id)
  if (change.kind === "move") return moveCard(board, change.cardId, change.to, change.index)
  return mergeBoards(board, parseBoard(change.board))
}

function sameBoard(left: KanbanBoard, right: KanbanBoard) {
  return KANBAN_COLUMNS.every((column) => {
    const a = left[column.id]
    const b = right[column.id]
    return a.length === b.length && a.every((card, index) => card.id === b[index]?.id && card.title === b[index]?.title)
  })
}

function boardText(board: KanbanBoard) {
  return `${JSON.stringify(board, null, 2)}\n`
}

async function writeChange(store: KanbanTextStore, change: KanbanChange): Promise<KanbanSave> {
  try {
    for (let attempt = 0; attempt < SAVE_ATTEMPTS; attempt += 1) {
      const current = await readBoard(store)
      const next = applyChange(current, change)
      if (sameBoard(next, current)) return { ok: true, board: current }
      const saved = await store.write(boardText(next))
      if (!saved) return { ok: false, board: current }
      const confirmed = await readBoard(store)
      if (sameBoard(confirmed, next)) return { ok: true, board: next }
    }
    return { ok: false, board: await readBoard(store) }
  } catch {
    return { ok: false, board: await readBoard(store) }
  }
}
