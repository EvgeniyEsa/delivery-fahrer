// Petra Secker, Erfstraße 43, Eschweiler. All seven subscription cards.
const PETRA_SECKER_IDS = new Set([
  "a86566d1-6c1b-4e3e-8af7-603e279f2733",
  "c84b7db4-81dc-47d6-86bc-bfc652706060",
  "7efb0454-e887-4b1a-af57-990127309e65",
  "b1f66e48-4646-4ab2-90f2-56727df04ced",
  "7bc44287-8825-4eb4-a939-45bc97653e1c",
  "14c05d16-a9c3-4c77-b523-619f373ed234",
  "46c7649c-80e5-486d-9922-9a2c25ab3fa2",
])

export function portalDeadlineHour(subscriberId: string) {
  if (PETRA_SECKER_IDS.has(subscriberId)) return 17
  return null
}
