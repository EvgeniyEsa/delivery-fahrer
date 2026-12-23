export const KANBAN_COLUMNS = [
  { id: "todo", title: "Todo" },
  { id: "progress", title: "In Progress" },
  { id: "done", title: "Done" },
  { id: "ideas", title: "Мысли на будущее" },
] as const

export type KanbanColumnId = (typeof KANBAN_COLUMNS)[number]["id"]

export const KANBAN_COLORS = [
  { id: "red", title: "Очень важно" },
  { id: "green", title: "Средняя важность" },
  { id: "yellow", title: "Слабая важность" },
  { id: "violet", title: "Мысли на будущее" },
] as const

export type KanbanColor = (typeof KANBAN_COLORS)[number]["id"]

export type KanbanCard = {
  id: string
  title: string
  doneAt?: string
  color?: KanbanColor
}

export type KanbanBoard = Record<KanbanColumnId, KanbanCard[]>

export function emptyBoard(): KanbanBoard {
  return { todo: [], progress: [], done: [], ideas: [] }
}

export function readKanbanColor(value: unknown): KanbanColor | "" {
  return value === "red" || value === "green" || value === "yellow" || value === "violet" ? value : ""
}

function withColor(card: KanbanCard, color: unknown): KanbanCard {
  const next = readKanbanColor(color)
  if (!next) {
    const plain = { ...card }
    delete plain.color
    return plain
  }
  return { ...card, color: next }
}

function importanceRank(color: KanbanColor | undefined) {
  if (color === "red") return 0
  if (color === "green") return 1
  if (color === "yellow") return 2
  return 3
}

export function sortByImportance(cards: KanbanCard[]) {
  return cards
    .map((card, index) => ({ card, index }))
    .sort((left, right) => importanceRank(left.card.color) - importanceRank(right.card.color) || left.index - right.index)
    .map((item) => item.card)
}

function sortBoard(board: KanbanBoard): KanbanBoard {
  const next = emptyBoard()
  for (const column of KANBAN_COLUMNS) next[column.id] = sortByImportance(board[column.id])
  return next
}

export function addCard(board: KanbanBoard, title: string, id: string, color: unknown = ""): KanbanBoard {
  const text = title.trim()
  if (!text || !id) return board
  return sortBoard({ ...board, todo: [...board.todo, withColor({ id, title: text }, color)] })
}

export function editCard(board: KanbanBoard, cardId: string, title: string, color: unknown): KanbanBoard {
  const text = title.trim()
  if (!cardId || !text) return board
  let found = false
  const next = emptyBoard()
  for (const column of KANBAN_COLUMNS) {
    next[column.id] = board[column.id].map((card) => {
      if (card.id !== cardId) return card
      found = true
      return withColor({ ...card, title: text }, color)
    })
  }
  return found ? sortBoard(next) : board
}

export function moveCard(
  board: KanbanBoard,
  cardId: string,
  to: KanbanColumnId,
  index: number,
  now = new Date().toISOString(),
): KanbanBoard {
  let card: KanbanCard | null = null
  let from: KanbanColumnId | null = null
  const next = emptyBoard()
  for (const column of KANBAN_COLUMNS) {
    for (const item of board[column.id]) {
      if (item.id === cardId) {
        card = item
        from = column.id
      } else next[column.id].push(item)
    }
  }
  if (!card || !from) return board
  const dest = next[to]
  const at = Math.max(0, Math.min(index, dest.length))
  dest.splice(at, 0, placedCard(card, from, to, now))
  return sortBoard(next)
}

function placedCard(card: KanbanCard, from: KanbanColumnId, to: KanbanColumnId, now: string): KanbanCard {
  const plain = withColor({ id: card.id, title: card.title }, card.color)
  if (to !== "done") return plain
  if (from === "done" && card.doneAt) return { ...plain, doneAt: card.doneAt }
  if (from === "done") return plain
  return { ...plain, doneAt: now }
}

function readDoneAt(value: unknown) {
  if (typeof value !== "string") return ""
  const text = value.trim()
  if (!text || Number.isNaN(Date.parse(text))) return ""
  return text
}

export function formatDoneAt(value: string) {
  const at = readDoneAt(value)
  if (!at) return ""
  return new Date(at).toLocaleString("ru-RU", {
    timeZone: "Europe/Berlin",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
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
      const doneAt = column.id === "done" ? readDoneAt(item.doneAt) : ""
      const card = withColor(doneAt ? { id, title, doneAt } : { id, title }, item.color)
      board[column.id].push(card)
    }
  }
  return sortBoard(board)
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
  return changed ? sortBoard(next) : server
}

export type KanbanChange =
  | { kind: "add"; id: string; title: string; color?: string }
  | { kind: "edit"; cardId: string; title: string; color?: string }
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
  if (change.kind === "add") return addCard(board, change.title, change.id, change.color)
  if (change.kind === "edit") return editCard(board, change.cardId, change.title, change.color)
  if (change.kind === "move") return moveCard(board, change.cardId, change.to, change.index)
  return mergeBoards(board, parseBoard(change.board))
}

function sameBoard(left: KanbanBoard, right: KanbanBoard) {
  return KANBAN_COLUMNS.every((column) => {
    const a = left[column.id]
    const b = right[column.id]
    return (
      a.length === b.length &&
      a.every(
        (card, index) =>
          card.id === b[index]?.id &&
          card.title === b[index]?.title &&
          (card.doneAt ?? "") === (b[index]?.doneAt ?? "") &&
          (card.color ?? "") === (b[index]?.color ?? ""),
      )
    )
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
