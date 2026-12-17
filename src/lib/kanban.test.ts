import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { addCard, createKanbanPersistence, emptyBoard, mergeBoards, moveCard, parseBoard } from "./kanban.ts"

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
    const moved = moveCard(start, "b", "done", 0)
    assert.deepEqual(moved.progress.map((card) => card.id), ["a"])
    assert.deepEqual(moved.done.map((card) => card.id), ["b"])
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
