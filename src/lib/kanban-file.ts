import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"

import { createKanbanPersistence, type KanbanChange } from "@/lib/kanban"
import { readStoredText, writeDataText } from "@/lib/stored-json"
import { localDataDir, localDataPath } from "./local-data-dir.ts"

const NAME = "kanban.json"
const FILE = localDataPath(NAME)

const persistence = createKanbanPersistence({
  async read() {
    const remote = await readStoredText(NAME)
    if (remote && remote.trim()) return remote
    try {
      return await readFile(FILE, "utf8")
    } catch {
      return null
    }
  },
  async write(body) {
    const remoteOk = await writeDataText(NAME, body)
    let localOk = false
    try {
      await mkdir(path.dirname(FILE), { recursive: true })
      await writeFile(FILE, body)
      localOk = true
    } catch {
      localOk = false
    }
    return remoteOk || localOk
  },
})

export function loadSharedKanban() {
  return persistence.load()
}

export function updateSharedKanban(change: KanbanChange) {
  return persistence.update(change)
}
