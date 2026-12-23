import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { describe, it } from "node:test"

import { localDataDir, localDataPath, localNotesDir } from "./local-data-dir.ts"

describe("local data beside the project", () => {
  it("reads data from the project folder when that folder is still there", () => {
    const root = mkdtempSync(path.join(tmpdir(), "dm-data-"))
    const project = path.join(root, "delivery-manager")
    mkdirSync(path.join(project, "data"), { recursive: true })
    writeFileSync(path.join(project, "data", "products.json"), "{}\n")
    assert.equal(localDataDir(project), path.join(project, "data"))
    assert.equal(localDataPath("products.json", project), path.join(project, "data", "products.json"))
  })

  it("reads data and notes from the folder next to the project after the move", () => {
    const root = mkdtempSync(path.join(tmpdir(), "dm-data-"))
    const project = path.join(root, "delivery-manager")
    mkdirSync(project, { recursive: true })
    mkdirSync(path.join(root, "data"), { recursive: true })
    mkdirSync(path.join(root, "notes"), { recursive: true })
    writeFileSync(path.join(root, "data", "heidbuechel-prices.json"), "{}\n")
    assert.equal(localDataDir(project), path.join(root, "data"))
    assert.equal(localNotesDir(project), path.join(root, "notes"))
    assert.equal(
      localDataPath("heidbuechel-prices.json", project),
      path.join(root, "data", "heidbuechel-prices.json"),
    )
  })

  it("keeps the sibling folder when the project data folder is gone", () => {
    const root = mkdtempSync(path.join(tmpdir(), "dm-data-"))
    const project = path.join(root, "delivery-manager")
    mkdirSync(project, { recursive: true })
    mkdirSync(path.join(root, "data"), { recursive: true })
    assert.equal(localDataDir(project).startsWith(project), false)
    assert.equal(localDataDir(project), path.join(root, "data"))
  })

  it("falls back to the project folder when neither data folder exists", () => {
    const root = mkdtempSync(path.join(tmpdir(), "dm-data-"))
    const project = path.join(root, "delivery-manager")
    mkdirSync(project, { recursive: true })
    assert.equal(localDataDir(project), path.join(project, "data"))
    assert.equal(localNotesDir(project), path.join(project, "notes"))
  })

  it("finds the live sibling data folder of this project", () => {
    const project = path.resolve(new URL("../..", import.meta.url).pathname)
    assert.equal(localDataDir(project), path.resolve(project, "..", "data"))
    assert.equal(localNotesDir(project), path.resolve(project, "..", "notes"))
  })
})
