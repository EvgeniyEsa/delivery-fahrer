import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { activeB2cClients, clientMatchesQuery } from "./b2c-client-search.ts"
import { HUBSPOT_CONTACTS } from "./hubspot-contacts.ts"

describe("B2C client search", () => {
  it("keeps the open list to active retail clients", () => {
    const listed = activeB2cClients([
      { name: "Anna", segment: "b2c", archived: false },
      { name: "Hotel", segment: "b2b", archived: false },
      { name: "Alt", segment: "b2c", archived: true },
    ])
    assert.deepEqual(listed.map((client) => client.name), ["Anna"])
  })

  it("finds Sabine Reinhard from the HubSpot export by the German and Russian name", () => {
    const sabine = HUBSPOT_CONTACTS.filter((contact) =>
      clientMatchesQuery("Sabine Reinhard", [contact.name, contact.email]),
    )
    assert.equal(sabine.length, 1)
    assert.equal(sabine[0]?.name, "Sabine Reinhardt")
    assert.equal(
      HUBSPOT_CONTACTS.filter((contact) => clientMatchesQuery("Сабина Райнхард", [contact.name, contact.email])).length,
      1,
    )
  })

  it("searches archived clients and other segments without dropping the retail name", () => {
    const directory = [
      { name: "Anna Aktiv", email: "anna@example.test", address: "", segment: "b2c", archived: false },
      { name: "Bruno Archiv", email: "", address: "Aachen", segment: "b2c", archived: true },
      { name: "Hotel Beispiel", email: "", address: "", segment: "b2b", archived: false },
    ]
    assert.equal(activeB2cClients(directory).length, 1)
    assert.equal(directory.filter((client) => clientMatchesQuery("Bruno", [client.name, client.email, client.address])).length, 1)
    assert.equal(directory.filter((client) => clientMatchesQuery("Hotel", [client.name, client.email])).length, 1)
    assert.equal(directory.filter((client) => clientMatchesQuery("Anna", [client.name, client.email])).length, 1)
  })
})
