export function driverPreview() {
  return process.env.DRIVER_PREVIEW === "1"
}

export function previewName(name: string) {
  if (!driverPreview()) return name
  return name.replace(/(\.[^./]+)$/, "-preview$1")
}

export function previewPath(notePath: string) {
  if (!driverPreview() || notePath.startsWith("preview/")) return notePath
  if (notePath === "manifest.json") return previewName(notePath)
  return `preview/${notePath}`
}
