import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import {
  ELSTER_FILE_NAME,
  WICHTIGE_COOKIE,
  WICHTIGE_TITLE,
  addVaultEntry,
  packWichtige,
  parseVault,
  removeVaultEntry,
  unpackWichtige,
  updateVaultEntry,
} from "./wichtige.ts"
import { readWichtigeGate, signWichtigeGate } from "./wichtige-gate.ts"

const page = readFileSync(new URL("../app/(dashboard)/finance/page.tsx", import.meta.url), "utf8")
const wichtigePage = readFileSync(new URL("../app/(dashboard)/finance/wichtige/page.tsx", import.meta.url), "utf8")
const tabs = readFileSync(new URL("../components/finance-tabs.tsx", import.meta.url), "utf8")
const board = readFileSync(new URL("../components/wichtige-board.tsx", import.meta.url), "utf8")
const lock = readFileSync(new URL("../components/wichtige-lock.tsx", import.meta.url), "utf8")
const actions = readFileSync(new URL("../app/(dashboard)/finance/actions.ts", import.meta.url), "utf8")
const fileRoute = readFileSync(new URL("../app/(dashboard)/finance/file/route.ts", import.meta.url), "utf8")
const gitignore = readFileSync(new URL("../../.gitignore", import.meta.url), "utf8")

describe("Finanzbericht Wichtige", () => {
  it("names the German tab Wichtige and keeps the ELSTER certificate file name", () => {
    assert.equal(WICHTIGE_TITLE, "Wichtige")
    assert.equal(ELSTER_FILE_NAME, "broetli_2026_elster_14.11.2026_13.02.pfx")
    assert.equal(WICHTIGE_COOKIE, "finance_wichtige")
  })

  it("puts a Wichtige tab inside Finanzbericht behind the finance password", () => {
    assert.match(page, /FinanceTabs/)
    assert.match(tabs, /Wichtige/)
    assert.match(tabs, /\/finance\/wichtige/)
    assert.match(wichtigePage, /FinanceLock/)
    assert.match(wichtigePage, /readFinanceGate/)
    assert.match(wichtigePage, /WichtigeLock/)
    assert.match(lock, /Passwort/)
    assert.match(actions, /openWichtige/)
    assert.match(actions, /financeReportPasswordOk/)
  })

  it("keeps the vault closed until the Wichtige password is accepted", async () => {
    const secret = "0123456789abcdef0123456789abcdef"
    const token = await signWichtigeGate(secret, 1_000)
    assert.equal(await readWichtigeGate(token ?? "", secret, 1_000), true)
    assert.equal(await readWichtigeGate(token ?? "", secret, 1_000 + 13 * 60 * 60 * 1000), false)
    assert.equal(await readWichtigeGate("broken", secret, 1_000), false)
    assert.equal(await readWichtigeGate(token ?? "", "short", 1_000), false)
    assert.match(wichtigePage, /readWichtigeGate/)
    assert.match(actions, /lockFinanceReport/)
    assert.match(actions, /WICHTIGE_COOKIE/)
  })

  it("stores service passwords encrypted and lets the office add, change and delete them", () => {
    const secret = "0123456789abcdef0123456789abcdef"
    const start = addVaultEntry([], {
      id: "elster",
      service: "ELSTER",
      login: "",
      password: "geheim",
      note: "Zertifikat",
    })
    assert.equal(start[0]?.service, "ELSTER")
    const packed = packWichtige(JSON.stringify(start), secret)
    assert.equal(packed.includes("geheim"), false)
    assert.deepEqual(parseVault(JSON.parse(unpackWichtige(packed, secret))), start)
    const changed = updateVaultEntry(start, "elster", { password: "neu" })
    assert.equal(changed[0]?.password, "neu")
    assert.deepEqual(removeVaultEntry(changed, "elster"), [])
    assert.throws(() => packWichtige("[]", "short"))
    assert.match(board, /summary-zebra/)
    assert.match(board, /Dienst/)
    assert.match(board, /Login/)
    assert.match(board, /Passwort/)
    assert.match(board, /Speichern/)
    assert.match(board, /Löschen/)
    assert.match(actions, /saveWichtigeEntry/)
    assert.match(actions, /deleteWichtigeEntry/)
  })

  it("offers the ELSTER certificate only after Wichtige is open", () => {
    assert.match(board, /ELSTER_FILE_NAME/)
    assert.match(board, /kind=elster/)
    assert.match(fileRoute, /kind === "elster"/)
    assert.match(fileRoute, /readWichtigeGate/)
    assert.match(fileRoute, /ELSTER_FILE_NAME/)
    assert.match(gitignore, /wichtige-elster\.pfx/)
    assert.match(gitignore, /wichtige-passwords/)
    assert.equal(page.includes("geheim"), false)
    assert.equal(wichtigePage.includes(ELSTER_FILE_NAME) || board.includes("ELSTER_FILE_NAME"), true)
  })

  it("does not mix Wichtige into the three Finanzbericht columns", () => {
    const columns = page.slice(page.indexOf("<FinanceColumns"), page.indexOf("<Papers"))
    const expand = readFileSync(new URL("./finance-expand.ts", import.meta.url), "utf8")
    assert.equal(columns.includes("Wichtige"), false)
    assert.match(expand, /lg:grid-cols-3/)
    assert.match(page, /title="Brötli"/)
    assert.match(page, /title="Gartenarbeit"/)
    assert.match(page, /title="Brötli Printen"/)
  })
})
