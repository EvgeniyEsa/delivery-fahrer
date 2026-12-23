import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { existsSync, readFileSync } from "node:fs"
import { describe, it } from "node:test"

const script = readFileSync(new URL("../../scripts/dm-arrival-hold.sh", import.meta.url), "utf8")

describe("deploy hold script", () => {
  it("names the personal data and notes folders beside the project", () => {
    assert.match(script, /PERSONAL_DATA=/)
    assert.match(script, /PERSONAL_NOTES=/)
    assert.match(script, /Desktop\/data/)
    assert.match(script, /Desktop\/notes/)
    assert.match(script, /личные файлы/)
  })

  it("does not move the personal folders that already sit outside the project", () => {
    assert.match(script, /skip personal/)
    assert.doesNotMatch(script, /mv .*PERSONAL_DATA/)
    assert.doesNotMatch(script, /mv .*PERSONAL_NOTES/)
    assert.doesNotMatch(script, /mv notes /)
    assert.doesNotMatch(script, /mv data\/products\.json/)
  })

  it("skips the personal folders after they sit beside the project", () => {
    const project = new URL("../..", import.meta.url).pathname
    assert.equal(existsSync(`${project}/data`), false)
    assert.equal(existsSync(`${project}/notes`), false)
    const run = spawnSync("bash", [`${project}/scripts/dm-arrival-hold.sh`], { encoding: "utf8" })
    assert.equal(run.status, 0)
    assert.match(run.stdout, /skip personal \/Users\/kristinaesaulko\/Desktop\/data/)
    assert.match(run.stdout, /skip personal \/Users\/kristinaesaulko\/Desktop\/notes/)
    assert.doesNotMatch(run.stdout, /project still has data or notes inside/)
  })
})
