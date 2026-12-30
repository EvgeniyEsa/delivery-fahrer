import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { coalesceRuns, shareDeliverySaves } from "./tour-send.ts"

type Args = [string, boolean, string?, string?, string?]

describe("sending a delivery once", () => {
  it("joins the queued resend to the save already on its way", async () => {
    const calls: Args[] = []
    const save = shareDeliverySaves(async (...args: Args) => {
      calls.push(args)
      await new Promise((resolve) => setTimeout(resolve, 5))
      return { ok: true }
    })
    const [queued, direct] = await Promise.all([
      save("sub:hotel:2026-12-28", false, "2026-12-28", "t1", ""),
      save("sub:hotel:2026-12-28", false, "2026-12-28", "t1"),
    ])
    assert.equal(queued.ok && direct.ok, true)
    assert.equal(calls.length, 1)
    await Promise.all([
      save("order-1", true, "2026-12-28", "t2"),
      save("pick:moss:2026-12-28", false, "2026-12-28", "t2"),
      save("order-2", true, "2026-12-28", "t2", "клиент отсутствует"),
    ])
    assert.equal(calls.length, 4)
  })

  it("lets the next attempt through after a failure", async () => {
    let count = 0
    const save = shareDeliverySaves<Args, { ok: boolean }>(async () => {
      count++
      if (count === 1) throw new Error("offline")
      return { ok: true }
    })
    await assert.rejects(save("order-1", true, "d", "t"), /offline/)
    assert.equal((await save("order-1", true, "d", "t")).ok, true)
    assert.equal(count, 2)
  })

  it("runs the queue flush one at a time and once more for new work", async () => {
    let running = 0
    let peak = 0
    let runs = 0
    const flush = coalesceRuns(async () => {
      running++
      peak = Math.max(peak, running)
      runs++
      await new Promise((resolve) => setTimeout(resolve, 5))
      running--
    })
    const first = flush()
    void flush()
    void flush()
    await first
    assert.equal(peak, 1)
    assert.equal(runs, 2)
    await flush()
    assert.equal(runs, 3)
  })

  it("sends every delivery through the shared sender", () => {
    for (const name of ["confirm-stop-button", "tour-sync", "bakery-note-camera"]) {
      const source = readFileSync(new URL(`../components/${name}.tsx`, import.meta.url), "utf8")
      assert.match(source, /import \{ saveStopDelivered \} from "@\/lib\/tour-delivery-send"/)
    }
    const sync = readFileSync(new URL("../components/tour-sync.tsx", import.meta.url), "utf8")
    assert.match(sync, /coalesceRuns\(flushOnce\)/)
    const actions = readFileSync(new URL("../app/driver/actions.ts", import.meta.url), "utf8")
    const save = actions.slice(actions.indexOf("export async function saveStopDelivered"), actions.indexOf("export async function confirmStopDelivered"))
    assert.match(save, /revalidatePath\("\/driver"\)/)
  })
})
