import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { currentOfficeDriver, driverPayPath, parseOfficeDrivers } from "./office-drivers.ts"

describe("office drivers", () => {
  it("keeps several drivers and marks the current one", () => {
    const drivers = parseOfficeDrivers({
      drivers: [
        { id: "anna", name: "Анна", current: false },
        { id: "current", name: "Водитель", current: true },
      ],
    })
    assert.equal(drivers.length, 2)
    assert.equal(currentOfficeDriver(drivers).id, "current")
    assert.equal(driverPayPath("anna"), "/drivers/anna/pay")
  })

  it("drops a broken row and does not invent a second driver", () => {
    const drivers = parseOfficeDrivers([{ id: "BAD ID", name: "Нет" }, { id: "anna", name: "Анна" }])
    assert.deepEqual(drivers, [{ id: "anna", name: "Анна", current: true }])
  })

  it("returns an empty list when the roster is missing", () => {
    assert.deepEqual(parseOfficeDrivers(null), [])
  })
})
