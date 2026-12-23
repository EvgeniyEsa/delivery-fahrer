export function driverCustomerDeliveryStarted(
  stops: ReadonlyArray<{ pickup?: string; done: boolean }>,
) {
  return stops.some((stop) => !stop.pickup && stop.done)
}

export function driverStopMapShown(input: { onRoad: boolean; deliveryStarted: boolean }) {
  return input.onRoad || input.deliveryStarted
}
