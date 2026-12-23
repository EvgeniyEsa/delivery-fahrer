export function customerCardShown(open: boolean) {
  return open ? "open" : "closed"
}

export function customerCardIsPartial(open: boolean, clipped: boolean) {
  return open && clipped
}
