import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import {
  chosenPortalBakery,
  isPortalBakery,
  mergeB2bPortals,
  parseB2bPortals,
  portalBakeryFromCard,
  withB2bPortal,
} from "./b2b-portal-create.ts"

const action = readFileSync(new URL("../app/(dashboard)/b2b-access/actions.ts", import.meta.url), "utf8")
const page = readFileSync(new URL("../app/(dashboard)/b2b-access/page.tsx", import.meta.url), "utf8")
const board = readFileSync(new URL("../components/b2b-password-board.tsx", import.meta.url), "utf8")
const login = readFileSync(new URL("../app/order/login/actions.ts", import.meta.url), "utf8")
const b2c = readFileSync(new URL("../app/(dashboard)/b2c-access/actions.ts", import.meta.url), "utf8")

const existing = [
  { token: "keep-kockartz", subscriberId: "hotel-landhaus", bakery: "Kockartz" as const },
  { token: "keep-moss", subscriberId: "cowork-ag", bakery: "Moss" as const },
]

describe("B2B order page bakery", () => {
  it("takes Heidbüchel from H articles on the Hotel Mykonos card", () => {
    assert.equal(
      portalBakeryFromCard({
        products: [{ article: "H1" }],
        comment: "Вторник–пятница. Пекарня Heidbüchel. Количество иногда меняется.",
      }),
      "Heidbüchel",
    )
  })

  it("takes Moss from M articles", () => {
    assert.equal(portalBakeryFromCard({ products: [{ article: "M12" }], comment: "" }), "Moss")
  })

  it("takes the bakery from the comment when articles are empty", () => {
    assert.equal(
      portalBakeryFromCard({ products: [{ article: "" }], comment: "Пекарня Kockartz." }),
      "Kockartz",
    )
  })

  it("leaves the bakery empty when articles point to two bakeries", () => {
    assert.equal(
      portalBakeryFromCard({
        products: [{ article: "H1" }, { article: "M2" }],
        comment: "",
      }),
      "",
    )
  })

  it("uses the bakery chosen on the card before the inferred one", () => {
    assert.equal(
      chosenPortalBakery("Moss", { products: [{ article: "H1" }], comment: "Пекарня Heidbüchel." }),
      "Moss",
    )
  })

  it("falls back to the card bakery when the form bakery is empty", () => {
    assert.equal(
      chosenPortalBakery("", { products: [{ article: "H1" }], comment: "" }),
      "Heidbüchel",
    )
  })

  it("rejects a bakery that is not Heidbüchel, Moss or Kockartz", () => {
    assert.equal(isPortalBakery("Printen"), false)
    assert.equal(chosenPortalBakery("Printen", { products: [], comment: "" }), "")
  })
})

describe("B2B order page create", () => {
  it("adds a portal for a B2B card that has none", () => {
    const next = withB2bPortal(existing, "hotel-mykonos", "Heidbüchel", "new-mykonos")
    assert.equal(next.created, true)
    assert.deepEqual(next.portal, {
      token: "new-mykonos",
      subscriberId: "hotel-mykonos",
      bakery: "Heidbüchel",
    })
    assert.equal(next.portals.length, 3)
    assert.equal(next.portals.some((portal) => portal.subscriberId === "hotel-landhaus"), true)
    assert.equal(next.portals.some((portal) => portal.subscriberId === "cowork-ag"), true)
  })

  it("keeps the existing token when the page is already there", () => {
    const next = withB2bPortal(existing, "cowork-ag", "Heidbüchel", "should-not-replace")
    assert.equal(next.created, false)
    assert.equal(next.portal.token, "keep-moss")
    assert.equal(next.portal.bakery, "Moss")
    assert.equal(next.portals.length, 2)
  })

  it("does not drop a remote portal when the local file is older", () => {
    const merged = mergeB2bPortals(
      [{ token: "local-only", subscriberId: "old-local", bakery: "Moss" }],
      existing,
    )
    assert.equal(merged.some((portal) => portal.token === "keep-kockartz"), true)
    assert.equal(merged.some((portal) => portal.token === "keep-moss"), true)
    assert.equal(merged.some((portal) => portal.subscriberId === "old-local"), true)
  })

  it("ignores broken portal rows", () => {
    assert.deepEqual(
      parseB2bPortals([
        { token: "ok", subscriberId: "card", bakery: "Heidbüchel" },
        { token: "", subscriberId: "card", bakery: "Heidbüchel" },
        { token: "bad", subscriberId: "card", bakery: "Printen" },
        null,
      ]),
      [{ token: "ok", subscriberId: "card", bakery: "Heidbüchel" }],
    )
  })
})

describe("B2B save creates the order page", () => {
  it("creates the portal after the password is saved", () => {
    const save = action.slice(action.indexOf("export async function saveB2bAccess"))
    const passwordAt = save.indexOf("saveB2bPassword")
    const portalAt = save.indexOf("ensureB2bPortal")
    assert.ok(passwordAt >= 0)
    assert.ok(portalAt > passwordAt)
    assert.match(save, /chosenPortalBakery/)
    assert.match(save, /Выберите пекарню/)
    assert.match(save, /Страница заказа создана/)
  })

  it("does not create a B2B page from the B2C save", () => {
    assert.equal(b2c.includes("ensureB2bPortal"), false)
  })

  it("shows the bakery choice on a B2B card without a page", () => {
    assert.match(page, /needsPortal/)
    assert.match(page, /portalBakeryFromCard/)
    assert.match(board, /name="bakery"/)
    assert.match(board, /Нажмите «Сохранить», и страница заказа создастся/)
  })

  it("opens the new page after login", () => {
    assert.match(login, /item\.subscriberId === record\.subscriberId/)
    assert.match(login, /redirect\(`\/order\/\$\{own\.token\}`\)/)
  })
})
