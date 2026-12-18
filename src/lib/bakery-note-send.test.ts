import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { commitNoteManifest, sendStagedNote } from "./bakery-note-send.ts"
import { clearStagedPhotos, listLocalPhotos, stagePhoto, stagedPhotos } from "./tour-device.ts"

describe("delivery note photos", () => {
  it("keeps the picture on the phone when the upload breaks", async () => {
    clearStagedPhotos()
    const phone = new Set<string>()
    stagePhoto({
      id: "moss",
      day: "2026-12-18",
      bakery: "Moss",
      createdAt: "2026-12-18T03:46:00.000Z",
      blob: new Blob(["note"]),
    })
    phone.add("moss")
    const ok = await sendStagedNote(
      "moss",
      async () => {
        throw new Error("offline")
      },
      (id) => {
        phone.delete(id)
      },
    )
    assert.equal(ok, false)
    assert.equal(phone.has("moss"), true)
    assert.equal(stagedPhotos("2026-12-18").some((photo) => photo.id === "moss"), true)
    const listed = await listLocalPhotos("2026-12-18")
    assert.equal(listed.some((photo) => photo.id === "moss"), true)
    clearStagedPhotos()
  })

  it("drops the phone copy only after the server accepts it", async () => {
    const phone = new Set(["kockartz"])
    const ok = await sendStagedNote(
      "kockartz",
      async () => true,
      (id) => {
        phone.delete(id)
      },
    )
    assert.equal(ok, true)
    assert.equal(phone.has("kockartz"), false)
  })

  it("keeps three delivery notes when they are photographed one after another", async () => {
    clearStagedPhotos()
    const shots = [
      ["heid", "Heidbüchel"],
      ["moss", "Moss"],
      ["kock", "Kockartz"],
    ] as const
    for (const [id, bakery] of shots) {
      stagePhoto({
        id,
        day: "2026-12-18",
        bakery,
        createdAt: "2026-12-18T03:20:00.000Z",
        blob: new Blob([id]),
      })
    }
    const ok = await sendStagedNote(
      "moss",
      async () => {
        throw new Error("offline")
      },
      () => {},
    )
    assert.equal(ok, false)
    const left = stagedPhotos("2026-12-18").map((photo) => photo.id).sort()
    assert.deepEqual(left, ["heid", "kock", "moss"])
    clearStagedPhotos()
  })

  it("keeps all three bakeries when their lists are saved at the same time", async () => {
    let current: Record<string, string> = {}
    const read = async () => ({ ...current })
    const write = async (next: Record<string, string>) => {
      await new Promise((resolve) => setTimeout(resolve, 15))
      current = { ...next }
      return true
    }
    const notes = [
      ["2026-12-18/heidbuechel/1.jpg", "03:20"],
      ["2026-12-18/moss/2.jpg", "03:46"],
      ["2026-12-18/kockartz/3.jpg", "03:50"],
    ] as const
    const saved = await Promise.all(
      notes.map(([path, at]) => commitNoteManifest(read, write, path, at)),
    )
    assert.deepEqual(saved, [true, true, true])
    assert.deepEqual(Object.keys(current).sort(), notes.map(([path]) => path).sort())
  })
})
