import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

import {
  PORTAL_TOUR_ABO_STEPS,
  PORTAL_TOUR_ORDER_STEPS,
  portalTourShouldAutoStart,
  portalTourSteps,
  portalTourStorageKey,
  targetNeedsScroll,
  tourCardPlace,
  tourScrollDelta,
  visibleTourSteps,
} from "./portal-tour.ts"

const root = new URL("../", import.meta.url)

function source(path: string) {
  return readFileSync(new URL(path, root), "utf8")
}

const view = { top: 0, bottom: 800, left: 0, right: 390, width: 390, height: 800 }

describe("Brötli portal tour", () => {
  it("keeps Bestellung and Abo steps in one file", () => {
    assert.deepEqual(
      PORTAL_TOUR_ORDER_STEPS.map((step) => step.id),
      ["day", "bakery", "quantity", "prices", "send", "invoices"],
    )
    assert.deepEqual(
      PORTAL_TOUR_ABO_STEPS.map((step) => step.id),
      ["day", "bakery", "quantity", "prices", "send", "repeat", "pause-open", "pause-from", "pause-to", "invoices"],
    )
    assert.equal(portalTourSteps("order"), PORTAL_TOUR_ORDER_STEPS)
    assert.equal(portalTourSteps("abo"), PORTAL_TOUR_ABO_STEPS)
    assert.equal(
      PORTAL_TOUR_ABO_STEPS.find((step) => step.id === "bakery")?.text,
      "Tippen Sie eine Bäckerei unter dem Kalender. Danach sehen Sie nur deren Brötchen. Eine Bäckerei ist eine Lieferung.",
    )
    assert.equal(
      PORTAL_TOUR_ABO_STEPS.some((step) => step.text.includes("Zwei oder drei Bäckereien")),
      false,
    )
    assert.equal(PORTAL_TOUR_ABO_STEPS.find((step) => step.id === "repeat")?.target, "repeat")
    assert.equal(PORTAL_TOUR_ABO_STEPS.find((step) => step.id === "repeat")?.fallback, undefined)
    assert.match(PORTAL_TOUR_ABO_STEPS.find((step) => step.id === "repeat")?.text ?? "", /Nur diesen Tag speichern/)
    assert.match(PORTAL_TOUR_ABO_STEPS.find((step) => step.id === "repeat")?.text ?? "", /gleichen Wochentage/)
    assert.match(PORTAL_TOUR_ORDER_STEPS.find((step) => step.id === "invoices")?.text ?? "", /Alle Rechnungen/)
    assert.match(PORTAL_TOUR_ABO_STEPS.find((step) => step.id === "invoices")?.text ?? "", /nicht sofort/)
  })

  it("starts once on the first visit and again only when asked", () => {
    assert.equal(portalTourStorageKey("order"), "brotli-portal-tour-order")
    assert.equal(portalTourStorageKey("abo"), "brotli-portal-tour-abo")
    assert.equal(portalTourShouldAutoStart(null, false), true)
    assert.equal(portalTourShouldAutoStart("1", false), false)
    assert.equal(portalTourShouldAutoStart("1", true), true)
  })

  it("scrolls when the bakery buttons are below the calendar or only partly on screen", () => {
    const visible = { top: 120, bottom: 220, left: 16, right: 360, width: 344, height: 100 }
    const below = { top: 860, bottom: 960, left: 16, right: 360, width: 344, height: 100 }
    const peeking = { top: 760, bottom: 860, left: 16, right: 360, width: 344, height: 100 }
    const above = { top: -80, bottom: -10, left: 16, right: 360, width: 344, height: 70 }
    assert.equal(targetNeedsScroll(visible, view), false)
    assert.equal(targetNeedsScroll(below, view), true)
    assert.equal(targetNeedsScroll(peeking, view), true)
    assert.equal(targetNeedsScroll(above, view), true)
    assert.equal(tourScrollDelta(visible, view, 220), 0)
    assert.equal(tourScrollDelta(below, view, 220) > 0, true)
    assert.equal(tourScrollDelta(peeking, view, 220) > 0, true)
  })

  it("moves the card with the target after the page scrolls", () => {
    const card = { width: 320, height: 200 }
    const first = tourCardPlace(
      { top: 100, bottom: 180, left: 20, right: 360, width: 340, height: 80 },
      card,
      view,
    )
    const later = tourCardPlace(
      { top: 300, bottom: 380, left: 20, right: 360, width: 340, height: 80 },
      card,
      view,
    )
    assert.equal(later.top - first.top, 200)
    assert.equal(later.left, first.left)
    const low = tourCardPlace(
      { top: 700, bottom: 780, left: 20, right: 360, width: 340, height: 80 },
      card,
      view,
    )
    assert.equal(low.top + card.height <= view.bottom, true)
  })

  it("skips a missing bakery or closed order and keeps the invoice step", () => {
    const open = new Set(["day", "bakery", "quantity", "prices", "send", "invoices"])
    const closed = new Set(["day", "invoices"])
    assert.deepEqual(
      visibleTourSteps(PORTAL_TOUR_ORDER_STEPS, (name) => open.has(name)).map((step) => step.id),
      ["day", "bakery", "quantity", "prices", "send", "invoices"],
    )
    assert.deepEqual(
      visibleTourSteps(PORTAL_TOUR_ORDER_STEPS, (name) => closed.has(name)).map((step) => step.id),
      ["day", "invoices"],
    )
    const aboClosedSheet = new Set(["day", "send", "pause", "invoices"])
    assert.deepEqual(
      visibleTourSteps(PORTAL_TOUR_ABO_STEPS, (name) => aboClosedSheet.has(name)).map((step) => step.id),
      ["day", "send", "repeat", "pause-open", "pause-from", "pause-to", "invoices"],
    )
    assert.equal(
      visibleTourSteps(PORTAL_TOUR_ABO_STEPS, (name) => aboClosedSheet.has(name)).some((step) => step.id === "repeat"),
      true,
    )
  })

  it("hangs the tour on the order pages without a tour library", () => {
    const order = source("app/order/[token]/page.tsx")
    const abo = source("app/abo/[token]/page.tsx")
    const login = source("app/order/login/page.tsx")
    const menu = source("components/order-documents-menu.tsx")
    const tourButton = source("components/portal-tour-button.tsx")
    const calendar = source("components/order-calendar.tsx")
    const form = source("components/b2b-order-form.tsx")
    const addresses = source("components/b2b-address-orders.tsx")
    const prices = source("components/order-prices.tsx")
    const pause = source("components/pause-range-calendar.tsx")
    const tour = source("components/portal-tour.tsx")
    const pack = readFileSync(new URL("../../package.json", import.meta.url), "utf8")
    assert.match(order, /<PortalTour kind="order"/)
    assert.match(abo, /<PortalTour kind="abo"/)
    assert.equal(login.includes("PortalTour"), false)
    assert.match(menu, /PortalTourButton/)
    assert.match(tourButton, /Tour zeigen/)
    assert.match(menu, /path === "rechnungen" \? "invoices"/)
    assert.match(calendar, /data-tour="day"/)
    assert.match(form, /data-tour="bakery"/)
    assert.match(form, /data-tour="quantity"/)
    assert.match(form, /data-tour="send"/)
    assert.match(form, /data-tour="repeat"/)
    assert.match(form, /Nur diesen Tag speichern/)
    assert.match(form, /PORTAL_TOUR_REPEAT_OPEN/)
    assert.match(tour, /PORTAL_TOUR_REPEAT_OPEN/)
    assert.match(addresses, /data-tour="bakery"/)
    assert.match(addresses, /"quantity"/)
    assert.match(addresses, /data-tour="send"/)
    assert.match(prices, /data-tour="prices"/)
    assert.match(pause, /data-tour="pause"/)
    assert.match(pause, /data-tour="pause-open"/)
    assert.match(pause, /"pause-from"/)
    assert.match(pause, /"pause-to"/)
    assert.match(pause, /PORTAL_TOUR_PAUSE_OPEN/)
    assert.match(pause, /tourDemo !== "off"/)
    assert.match(tour, /PORTAL_TOUR_PAUSE_FROM/)
    assert.match(tour, /PORTAL_TOUR_PAUSE_TO/)
    assert.match(tour, /tourScrollDelta/)
    assert.match(tour, /scrollBy/)
    assert.match(tour, /scrollIntoView/)
    assert.match(tour, /Tour überspringen/)
    assert.equal(pack.includes("intro.js"), false)
    assert.equal(pack.includes("shepherd"), false)
    assert.equal(pack.includes("driver.js"), false)
    assert.equal(pack.includes("react-joyride"), false)
  })

  it("points every choice and button step at its own control", () => {
    const orderTargets = Object.fromEntries(PORTAL_TOUR_ORDER_STEPS.map((step) => [step.id, step.target]))
    const aboTargets = Object.fromEntries(PORTAL_TOUR_ABO_STEPS.map((step) => [step.id, step.target]))
    assert.deepEqual(orderTargets, {
      day: "day",
      bakery: "bakery",
      quantity: "quantity",
      prices: "prices",
      send: "send",
      invoices: "invoices",
    })
    assert.deepEqual(aboTargets, {
      day: "day",
      bakery: "bakery",
      quantity: "quantity",
      prices: "prices",
      send: "send",
      repeat: "repeat",
      "pause-open": "pause-open",
      "pause-from": "pause-from",
      "pause-to": "pause-to",
      invoices: "invoices",
    })
    const form = source("components/b2b-order-form.tsx")
    const repeatBlock = form.slice(form.indexOf('data-tour="repeat"'), form.indexOf('data-tour="repeat"') + 700)
    assert.match(repeatBlock, /Nur diesen Tag speichern/)
    assert.match(repeatBlock, /remainingWeekdayLabel/)
  })

  it("leaves the phone order layout classes unchanged", () => {
    const layout = source("lib/customer-order-layout.ts")
    assert.match(layout, /flex-col/)
    assert.match(layout, /md:flex-row/)
    assert.match(layout, /overflow-x-clip/)
    assert.match(source("components/b2b-order-form.tsx"), /grid-cols-1 gap-2 sm:grid-cols-3/)
  })
})
