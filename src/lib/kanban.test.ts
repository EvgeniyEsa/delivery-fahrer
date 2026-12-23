import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { readFileSync } from "node:fs"

import { addCard, createKanbanPersistence, editCard, emptyBoard, formatDoneAt, mergeBoards, moveCard, parseBoard } from "./kanban.ts"

describe("office kanban", () => {
  it("adds a task to Todo and ignores a blank title", () => {
    const board = addCard(emptyBoard(), "  Позвонить клиенту  ", "a")
    assert.deepEqual(board.todo, [{ id: "a", title: "Позвонить клиенту" }])
    assert.equal(addCard(board, "   ", "b"), board)
  })

  it("moves a card into another column", () => {
    const start = addCard(addCard(emptyBoard(), "Первая", "a"), "Вторая", "b")
    const moved = moveCard(start, "a", "progress", 0)
    assert.deepEqual(moved.todo.map((card) => card.id), ["b"])
    assert.deepEqual(moved.progress.map((card) => card.id), ["a"])
    assert.deepEqual(moved.done, [])
  })

  it("inserts a card at the requested place and can put it in Done", () => {
    const start = {
      ...emptyBoard(),
      progress: [
        { id: "a", title: "А" },
        { id: "b", title: "Б" },
      ],
    }
    const moved = moveCard(start, "b", "done", 0, "2026-12-19T07:10:00.000Z")
    assert.deepEqual(moved.progress.map((card) => card.id), ["a"])
    assert.deepEqual(moved.done, [{ id: "b", title: "Б", doneAt: "2026-12-19T07:10:00.000Z" }])
  })

  it("stamps the time when a card is moved into Done", () => {
    const start = addCard(emptyBoard(), "Проверить Go", "a")
    const moved = moveCard(start, "a", "done", 0, "2026-12-19T08:06:00.000Z")
    assert.equal(moved.done[0]?.doneAt, "2026-12-19T08:06:00.000Z")
    assert.equal(moved.todo[0], undefined)
  })

  it("keeps the Done time when the card is only reordered inside Done", () => {
    const start = {
      ...emptyBoard(),
      done: [
        { id: "a", title: "А", doneAt: "2026-12-19T07:00:00.000Z" },
        { id: "b", title: "Б", doneAt: "2026-12-19T07:05:00.000Z" },
      ],
    }
    const moved = moveCard(start, "a", "done", 1, "2026-12-19T09:00:00.000Z")
    assert.deepEqual(moved.done.map((card) => card.id), ["b", "a"])
    assert.equal(moved.done[1]?.doneAt, "2026-12-19T07:00:00.000Z")
  })

  it("clears the Done time when the card leaves Done", () => {
    const start = {
      ...emptyBoard(),
      done: [{ id: "a", title: "А", doneAt: "2026-12-19T07:00:00.000Z" }],
    }
    const moved = moveCard(start, "a", "progress", 0, "2026-12-19T09:00:00.000Z")
    assert.deepEqual(moved.progress, [{ id: "a", title: "А" }])
    assert.equal(moved.progress[0]?.doneAt, undefined)
  })

  it("stamps a new time when the card is moved into Done again", () => {
    const start = {
      ...emptyBoard(),
      progress: [{ id: "a", title: "А" }],
    }
    const first = moveCard(start, "a", "done", 0, "2026-12-19T07:00:00.000Z")
    const back = moveCard(first, "a", "todo", 0, "2026-12-19T08:00:00.000Z")
    const again = moveCard(back, "a", "done", 0, "2026-12-19T09:15:00.000Z")
    assert.equal(again.done[0]?.doneAt, "2026-12-19T09:15:00.000Z")
  })

  it("shows the Done time as date and time in Berlin", () => {
    assert.equal(formatDoneAt("2026-12-19T07:06:00.000Z"), "19.12.2026, 08:06")
    assert.equal(formatDoneAt(""), "")
    assert.equal(formatDoneAt("не время"), "")
  })

  it("reorders a card inside the same column", () => {
    const start = {
      ...emptyBoard(),
      todo: [
        { id: "a", title: "А" },
        { id: "b", title: "Б" },
        { id: "c", title: "В" },
      ],
    }
    const moved = moveCard(start, "a", "todo", 2)
    assert.deepEqual(moved.todo.map((card) => card.id), ["b", "c", "a"])
  })

  it("leaves the board unchanged when the card is missing", () => {
    const start = addCard(emptyBoard(), "Одна", "a")
    assert.equal(moveCard(start, "missing", "done", 0), start)
  })

  it("reads a saved board and drops broken rows", () => {
    const board = parseBoard({
      todo: [{ id: "a", title: "Живая" }, { id: "", title: "Пустая" }, null],
      progress: [{ id: "a", title: "Дубль" }, { id: "b", title: "В работе" }],
      done: "нет",
    })
    assert.deepEqual(board.todo, [{ id: "a", title: "Живая" }])
    assert.deepEqual(board.progress, [{ id: "b", title: "В работе" }])
    assert.deepEqual(board.done, [])
  })

  it("keeps a Done timestamp and drops a broken one", () => {
    const board = parseBoard({
      todo: [{ id: "open", title: "Ещё нет", doneAt: "2026-12-19T07:00:00.000Z" }],
      progress: [],
      done: [
        { id: "ok", title: "Проверено", doneAt: "2026-12-19T07:06:00.000Z" },
        { id: "bad", title: "Без времени", doneAt: "вчера" },
        { id: "old", title: "Старая" },
      ],
    })
    assert.deepEqual(board.todo, [{ id: "open", title: "Ещё нет" }])
    assert.deepEqual(board.done, [
      { id: "ok", title: "Проверено", doneAt: "2026-12-19T07:06:00.000Z" },
      { id: "bad", title: "Без времени" },
      { id: "old", title: "Старая" },
    ])
  })

  it("saves red, green and yellow as task importance and ignores any other color", () => {
    const red = addCard(emptyBoard(), "Срочно", "a", "red")
    const green = addCard(red, "Средняя", "b", "green")
    const yellow = addCard(green, "Слабая", "c", "yellow")
    const other = addCard(yellow, "Синяя", "d", "blue")
    assert.deepEqual(yellow.todo, [
      { id: "a", title: "Срочно", color: "red" },
      { id: "b", title: "Средняя", color: "green" },
      { id: "c", title: "Слабая", color: "yellow" },
    ])
    assert.deepEqual(other.todo[3], { id: "d", title: "Синяя" })
  })

  it("saves a light violet card for future thoughts", () => {
    const board = addCard(emptyBoard(), "Мысли на будущее: карточка доставки", "idea", "violet")
    assert.deepEqual(board.todo, [
      { id: "idea", title: "Мысли на будущее: карточка доставки", color: "violet" },
    ])
  })

  it("keeps future thoughts in their own column", () => {
    const start = addCard(emptyBoard(), "Партнёрство водителей", "idea", "violet")
    const moved = moveCard(start, "idea", "ideas", 0)
    assert.deepEqual(moved.todo, [])
    assert.deepEqual(moved.ideas, [{ id: "idea", title: "Партнёрство водителей", color: "violet" }])
    assert.equal(emptyBoard().ideas.length, 0)
  })

  it("changes the title and importance color when the card is edited", () => {
    const start = addCard(emptyBoard(), "Старая", "a", "yellow")
    const edited = editCard(start, "a", "  Новая  ", "red")
    assert.deepEqual(edited.todo, [{ id: "a", title: "Новая", color: "red" }])
    const cleared = editCard(edited, "a", "Новая", "")
    assert.deepEqual(cleared.todo, [{ id: "a", title: "Новая" }])
    assert.equal(editCard(start, "missing", "Нет", "green"), start)
    assert.equal(editCard(start, "a", "   ", "green"), start)
  })

  it("keeps the importance color when the card moves to another column", () => {
    const start = addCard(emptyBoard(), "Важная", "a", "red")
    const moved = moveCard(start, "a", "progress", 0)
    assert.deepEqual(moved.progress, [{ id: "a", title: "Важная", color: "red" }])
    const done = moveCard(moved, "a", "done", 0, "2026-12-21T04:00:00.000Z")
    assert.deepEqual(done.done, [{ id: "a", title: "Важная", color: "red", doneAt: "2026-12-21T04:00:00.000Z" }])
  })

  it("reads the importance colors and the light violet future-thought color from a saved board", () => {
    const board = parseBoard({
      todo: [
        { id: "a", title: "Красная", color: "red" },
        { id: "b", title: "Зелёная", color: "green" },
        { id: "c", title: "Жёлтая", color: "yellow" },
        { id: "v", title: "Мысли на будущее", color: "violet" },
        { id: "d", title: "Чужая", color: "blue" },
      ],
      progress: [],
      done: [],
    })
    assert.deepEqual(board.todo, [
      { id: "a", title: "Красная", color: "red" },
      { id: "b", title: "Зелёная", color: "green" },
      { id: "c", title: "Жёлтая", color: "yellow" },
      { id: "v", title: "Мысли на будущее", color: "violet" },
      { id: "d", title: "Чужая" },
    ])
  })

  it("puts a new red card at the top and sorts red, then green, then yellow", () => {
    const start = addCard(addCard(addCard(emptyBoard(), "Жёлтая", "y", "yellow"), "Зелёная", "g", "green"), "Без цвета", "n")
    const next = addCard(start, "Красная", "r", "red")
    assert.deepEqual(next.todo.map((card) => card.id), ["r", "g", "y", "n"])
  })

  it("lifts a card to the top when it is edited to red", () => {
    const start = addCard(addCard(emptyBoard(), "Обычная", "a"), "Слабая", "b", "yellow")
    const edited = editCard(start, "b", "Слабая", "red")
    assert.deepEqual(edited.todo.map((card) => card.id), ["b", "a"])
    assert.equal(edited.todo[0]?.color, "red")
  })

  it("sorts cards that were already saved", () => {
    const board = parseBoard({
      todo: [
        { id: "n", title: "Без цвета" },
        { id: "y", title: "Жёлтая", color: "yellow" },
        { id: "r", title: "Красная", color: "red" },
        { id: "g", title: "Зелёная", color: "green" },
      ],
      progress: [
        { id: "p2", title: "Позже", color: "yellow" },
        { id: "p1", title: "Раньше", color: "red" },
      ],
      done: [],
    })
    assert.deepEqual(board.todo.map((card) => card.id), ["r", "g", "y", "n"])
    assert.deepEqual(board.progress.map((card) => card.id), ["p1", "p2"])
  })

  it("keeps server cards and appends cards that exist only on another device", () => {
    const server = addCard(emptyBoard(), "На сервере", "server")
    const phone = {
      ...emptyBoard(),
      todo: [{ id: "server", title: "На сервере" }],
      progress: [{ id: "phone", title: "С телефона" }],
    }
    const merged = mergeBoards(server, phone)
    assert.deepEqual(merged.todo.map((card) => card.id), ["server"])
    assert.deepEqual(merged.progress.map((card) => card.id), ["phone"])
    assert.equal(mergeBoards(server, server), server)
  })
})

describe("shared kanban store", () => {
  function memoryStore(initial: string | null = null) {
    let text = initial
    let writes = 0
    let fail = false
    return {
      store: {
        async read() {
          return text
        },
        async write(body: string) {
          writes += 1
          if (fail) return false
          text = body
          return true
        },
      },
      writes: () => writes,
      fail: (value: boolean) => {
        fail = value
      },
      text: () => text,
    }
  }

  it("shows a card saved on one device to the other", async () => {
    const memory = memoryStore()
    const phone = createKanbanPersistence(memory.store)
    const computer = createKanbanPersistence(memory.store)
    const saved = await phone.update({ kind: "add", id: "a", title: "  Позвонить  " })
    assert.equal(saved.ok, true)
    assert.deepEqual(saved.board.todo, [{ id: "a", title: "Позвонить" }])
    const seen = await computer.load()
    assert.deepEqual(seen.todo, [{ id: "a", title: "Позвонить" }])
    const moved = await computer.update({ kind: "move", cardId: "a", to: "done", index: 0 })
    assert.deepEqual((await phone.load()).done.map((card) => card.id), ["a"])
    assert.equal(typeof moved.board.done[0]?.doneAt, "string")
    assert.equal(Number.isNaN(Date.parse(moved.board.done[0]?.doneAt ?? "")), false)
    assert.equal((await phone.load()).done[0]?.doneAt, moved.board.done[0]?.doneAt)
    assert.deepEqual(moved.board.todo, [])
  })

  it("keeps both cards when two devices add at the same time", async () => {
    const memory = memoryStore()
    const shared = createKanbanPersistence(memory.store)
    const [first, second] = await Promise.all([
      shared.update({ kind: "add", id: "phone", title: "С телефона" }),
      shared.update({ kind: "add", id: "desk", title: "С компьютера" }),
    ])
    assert.equal(first.ok, true)
    assert.equal(second.ok, true)
    assert.deepEqual(
      second.board.todo.map((card) => card.id).sort(),
      ["desk", "phone"],
    )
    assert.equal(memory.writes(), 2)
  })

  it("does not replace the saved board when the write fails", async () => {
    const memory = memoryStore()
    const shared = createKanbanPersistence(memory.store)
    await shared.update({ kind: "add", id: "a", title: "Живая" })
    memory.fail(true)
    const failed = await shared.update({ kind: "add", id: "b", title: "Новая" })
    assert.equal(failed.ok, false)
    assert.deepEqual(failed.board.todo.map((card) => card.id), ["a"])
    assert.deepEqual((await shared.load()).todo.map((card) => card.id), ["a"])
  })

  it("reads a broken file as an empty board and ignores a blank add", async () => {
    const memory = memoryStore("{")
    const shared = createKanbanPersistence(memory.store)
    assert.deepEqual(await shared.load(), emptyBoard())
    const blank = await shared.update({ kind: "add", id: "a", title: "   " })
    assert.equal(blank.ok, true)
    assert.equal(memory.writes(), 0)
    const missing = await shared.update({ kind: "move", cardId: "gone", to: "progress", index: 0 })
    assert.deepEqual(missing.board, emptyBoard())
    assert.equal(memory.writes(), 0)
  })

  it("adopts cards from a browser and keeps them after another device opens the board", async () => {
    const memory = memoryStore()
    const shared = createKanbanPersistence(memory.store)
    await shared.update({ kind: "add", id: "server", title: "Уже есть" })
    const adopted = await shared.update({
      kind: "adopt",
      board: {
        todo: [{ id: "server", title: "Уже есть" }, { id: "local", title: "Из браузера" }],
        progress: [],
        done: [{ id: "done", title: "Готово" }],
      },
    })
    assert.equal(adopted.ok, true)
    assert.deepEqual(adopted.board.todo.map((card) => card.id), ["server", "local"])
    assert.deepEqual(adopted.board.done.map((card) => card.id), ["done"])
    const again = createKanbanPersistence(memory.store)
    assert.deepEqual((await again.load()).todo.map((card) => card.title), ["Уже есть", "Из браузера"])
  })

  it("reapplies a card when another save lands in the middle of the write", async () => {
    let text: string | null = null
    const shared = createKanbanPersistence({
      async read() {
        return text
      },
      async write(body) {
        text = body
        const saved = parseBoard(JSON.parse(body))
        const hasPhone = saved.todo.some((card) => card.id === "phone")
        const hasDesk = saved.todo.some((card) => card.id === "desk")
        if (hasPhone && !hasDesk) {
          text = `${JSON.stringify(addCard(emptyBoard(), "С компьютера", "desk"), null, 2)}\n`
        }
        return true
      },
    })
    const saved = await shared.update({ kind: "add", id: "phone", title: "С телефона" })
    assert.equal(saved.ok, true)
    assert.deepEqual(saved.board.todo.map((card) => card.id), ["desk", "phone"])
    assert.deepEqual((await shared.load()).todo.map((card) => card.id), ["desk", "phone"])
  })
})

describe("Done cards on the board", () => {
  it("shows the saved time only on cards in Done", () => {
    const board = readFileSync(new URL("../components/kanban-board.tsx", import.meta.url), "utf8")
    assert.match(board, /column\.id === "done"/)
    assert.match(board, /formatDoneAt\(card\.doneAt\)/)
    assert.match(board, /card\.doneAt/)
  })

  it("lets a card be colored by importance when it is created or edited", () => {
    const board = readFileSync(new URL("../components/kanban-board.tsx", import.meta.url), "utf8")
    const colors = readFileSync(new URL("./kanban.ts", import.meta.url), "utf8")
    assert.match(colors, /Очень важно/)
    assert.match(colors, /Средняя важность/)
    assert.match(colors, /Слабая важность/)
    assert.match(board, /KANBAN_COLORS/)
    assert.match(board, /editKanbanCard/)
    assert.match(board, /color === "red"/)
    assert.match(board, /color === "green"/)
    assert.match(board, /color === "yellow"/)
    assert.match(colors, /Мысли на будущее/)
    assert.match(board, /color === "violet"/)
    assert.match(board, /violet-100|f3e8ff|ede9fe/)
    assert.match(colors, /id: "ideas", title: "Мысли на будущее"/)
    assert.match(board, /lg:grid-cols-4/)
    assert.doesNotMatch(colors, /Средней сложности|Слабой сложности|синий|blue/)
    assert.doesNotMatch(board, /Средней сложности|Слабой сложности|синий|blue/)
  })
})
