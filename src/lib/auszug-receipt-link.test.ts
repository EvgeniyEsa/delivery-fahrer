import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import { applyManualAuszugLinks, auszugAmountMatches, dropAuszugReceiptLinks } from "./auszug-receipt-link.ts"
import { matchAuszug, type AuszugLine, type AuszugReceipt } from "./finance-auszug.ts"

const line: AuszugLine = {
  id: "dhl-1",
  date: "2026-10-12",
  amount: 6.19,
  signed: -6.19,
  direction: "out",
  counterparty: "DHL",
  purpose: "Paket",
}

const receipt: AuszugReceipt = {
  id: "receipt-1",
  date: "2026-09-01",
  dateRecognized: true,
  gross: 6.19,
  seller: "Andere Firma",
}

describe("Auszug paperclip document", () => {
  it("treats the same cent amount as a match and a different amount as no match", () => {
    assert.equal(auszugAmountMatches(6.19, 6.19), true)
    assert.equal(auszugAmountMatches(-6.19, 6.19), true)
    assert.equal(auszugAmountMatches(6.19, 6.2), false)
  })

  it("puts a check on the chosen line when the uploaded document amount matches, even if seller and date do not", () => {
    const auto = matchAuszug([line], [receipt])
    assert.equal(auto.lines[0]?.status, "open")
    const linked = applyManualAuszugLinks(auto, { "dhl-1": "receipt-1" }, [receipt])
    assert.equal(linked.lines[0]?.status, "matched")
    assert.equal(linked.lines[0]?.receiptId, "receipt-1")
    assert.equal(linked.receipts[0]?.status, "matched")
    assert.equal(linked.receipts[0]?.lineId, "dhl-1")
  })

  it("leaves the line open when the linked receipt is gone", () => {
    const auto = matchAuszug([line], [])
    const linked = applyManualAuszugLinks(auto, { "dhl-1": "missing" }, [])
    assert.equal(linked.lines[0]?.status, "open")
    assert.deepEqual(dropAuszugReceiptLinks({ "dhl-1": "receipt-1", "dhl-2": "receipt-2" }, ["receipt-1"]), { "dhl-2": "receipt-2" })
  })

  it("keeps amount, check, category and paperclip on the same columns in every month", () => {
    const inbox = readFileSync(new URL("../components/auszug-inbox.tsx", import.meta.url), "utf8")
    assert.equal(inbox.includes("table-fixed"), false)
    assert.match(inbox, /max-w-full/)
    assert.equal(inbox.includes("min-w-[52rem]"), false)
    assert.equal(inbox.includes("w-max"), false)
    assert.equal(inbox.includes("<colgroup>"), false)
    assert.equal(inbox.includes(">Кто<"), false)
    assert.match(inbox, />Банк</)
    assert.match(inbox, />Сумма</)
    assert.match(inbox, />Категория</)
    assert.match(inbox, /data-auszug-amount/)
    assert.match(inbox, /break-words/)
    assert.equal(inbox.includes("auszugNameColumnCh"), false)
  })

  it("puts a paperclip on each Finanzbericht Auszug row and keeps the category select", () => {
    const inbox = readFileSync(new URL("../components/auszug-inbox.tsx", import.meta.url), "utf8")
    const actions = readFileSync(new URL("../app/(dashboard)/finance/actions.ts", import.meta.url), "utf8")
    const page = readFileSync(new URL("../app/(dashboard)/finance/page.tsx", import.meta.url), "utf8")
    const store = readFileSync(new URL("./receipt-store.ts", import.meta.url), "utf8")
    assert.match(inbox, /AuszugPaperclip/)
    assert.match(inbox, /attachFinanceAuszugReceipt/)
    assert.match(inbox, /📎/)
    assert.match(inbox, /AuszugCategorySelect/)
    assert.match(inbox, /summary-zebra/)
    assert.equal(inbox.includes("table-fixed"), false)
    assert.equal(inbox.includes("<colgroup>"), false)
    assert.match(actions, /export async function attachFinanceAuszugReceipt/)
    assert.match(actions, /auszugReceiptFitsLine/)
    assert.match(actions, /saveAuszugReceiptLink/)
    assert.match(page, /applyManualAuszugLinks/)
    assert.match(page, /listAuszugReceiptLinks/)
    assert.match(store, /dropAuszugReceiptLinksForReceipts/)
  })

  it("opens the attached receipt preview from the Auszug check", () => {
    const inbox = readFileSync(new URL("../components/auszug-inbox.tsx", import.meta.url), "utf8")
    const preview = readFileSync(new URL("../components/finance-preview.tsx", import.meta.url), "utf8")
    const page = readFileSync(new URL("../app/(dashboard)/finance/page.tsx", import.meta.url), "utf8")
    const row = inbox.slice(inbox.indexOf("function AuszugRow"), inbox.indexOf("function AuszugPaperclip"))
    assert.match(row, /data-auszug-document/)
    assert.match(row, /FinancePreview/)
    assert.match(row, /trigger="check"/)
    assert.match(row, /financeFileHref\("receipt", line\.receiptId\)/)
    assert.equal(row.includes('target="_blank"'), false)
    assert.match(preview, /trigger === "check"/)
    assert.match(preview, /data-finance-viewer/)
    assert.match(page, /documents=\{receiptFiles\}/)
    assert.match(inbox, /data-auszug-bank/)
    assert.match(inbox, /AuszugPaperclip/)
  })
})
