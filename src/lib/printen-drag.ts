export function printenDragStarts(pointerType: string, button = 0): boolean {
  return pointerType === "mouse" && button === 0
}
