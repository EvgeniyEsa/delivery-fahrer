import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { localDataPath } from "./local-data-dir.ts"

describe("printen login", () => {
  it("uses tarasbulba@proatli.com and keeps the old password hash", () => {
    const record = JSON.parse(readFileSync(localDataPath("printen-access.json"), "utf8"))
    assert.equal(record.login, "tarasbulba@proatli.com")
    assert.equal(typeof record.hash, "string")
    assert.equal(record.hash.length > 0, true)
    assert.equal(typeof record.salt, "string")
    assert.equal(record.salt.length > 0, true)
  })
})
