import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"
import { inflateSync } from "node:zlib"

const manifest = readFileSync(new URL("../../public/driver/manifest.json", import.meta.url), "utf8")
const webmanifest = readFileSync(new URL("../../public/driver.webmanifest", import.meta.url), "utf8")
const layout = readFileSync(new URL("../app/driver/layout.tsx", import.meta.url), "utf8")

function pngInfo(path: string) {
  const bytes = readFileSync(new URL(path, import.meta.url))
  assert.equal(bytes.subarray(0, 8).toString("hex"), "89504e470d0a1a0a")
  const width = bytes.readUInt32BE(16)
  const height = bytes.readUInt32BE(20)
  const colorType = bytes[25]
  return { bytes, width, height, colorType }
}

function cornerAlpha(path: string) {
  const { bytes, width, height, colorType } = pngInfo(path)
  assert.equal(colorType, 6)
  const idat: Buffer[] = []
  let offset = 8
  while (offset < bytes.length) {
    const length = bytes.readUInt32BE(offset)
    const type = bytes.subarray(offset + 4, offset + 8).toString("ascii")
    if (type === "IDAT") idat.push(bytes.subarray(offset + 8, offset + 8 + length))
    offset += 12 + length
  }
  const raw = inflateSync(Buffer.concat(idat))
  const stride = width * 4
  const rows: Buffer[] = []
  let cursor = 0
  let previous = Buffer.alloc(stride)
  for (let y = 0; y < height; y += 1) {
    const filter = raw[cursor]
    cursor += 1
    const row = Buffer.from(raw.subarray(cursor, cursor + stride))
    cursor += stride
    for (let i = 0; i < stride; i += 1) {
      const left = i >= 4 ? row[i - 4] : 0
      const up = previous[i]
      const upLeft = i >= 4 ? previous[i - 4] : 0
      if (filter === 1) row[i] = (row[i] + left) & 255
      else if (filter === 2) row[i] = (row[i] + up) & 255
      else if (filter === 3) row[i] = (row[i] + Math.floor((left + up) / 2)) & 255
      else if (filter === 4) {
        const p = left + up - upLeft
        const pa = Math.abs(p - left)
        const pb = Math.abs(p - up)
        const pc = Math.abs(p - upLeft)
        const pr = pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft
        row[i] = (row[i] + pr) & 255
      }
    }
    rows.push(row)
    previous = row
  }
  const pixel = (x: number, y: number) => {
    const i = x * 4
    return [rows[y][i], rows[y][i + 1], rows[y][i + 2], rows[y][i + 3]]
  }
  return {
    width,
    height,
    corners: [
      pixel(0, 0),
      pixel(width - 1, 0),
      pixel(0, height - 1),
      pixel(width - 1, height - 1),
    ],
  }
}

const APP_GRAY = [60, 63, 70, 255]

describe("driver Fluffykon icon", () => {
  it("keeps the cut-out character on the gray app background at every manifest size", () => {
    for (const file of [
      "../../public/driver/mark-512.png",
      "../../public/driver/mark-192.png",
      "../../public/driver/mark-180.png",
      "../../public/driver/icon-512.png",
      "../../public/driver/icon-192.png",
      "../../public/driver/apple-touch-icon.png",
      "../../public/driver/mark-512-maskable.png",
    ]) {
      const info = cornerAlpha(file)
      assert.equal(info.width, info.height)
      assert.deepEqual(info.corners, [APP_GRAY, APP_GRAY, APP_GRAY, APP_GRAY])
      for (const corner of info.corners) {
        assert.notDeepEqual(corner.slice(0, 3), [0, 0, 0])
      }
    }
    assert.equal(pngInfo("../../public/driver/mark-512.png").width, 512)
    assert.equal(pngInfo("../../public/driver/mark-192.png").width, 192)
    assert.equal(pngInfo("../../public/driver/mark-180.png").width, 180)
  })

  it("points the driver manifest at the gray icons and keeps a padded maskable icon", () => {
    assert.match(manifest, /"background_color": "#3c3f46"/)
    assert.doesNotMatch(manifest, /"background_color": "#000/)
    assert.match(webmanifest, /"background_color": "#3c3f46"/)
    assert.match(manifest, /\/driver\/mark-192\.png\?v=45/)
    assert.match(manifest, /\/driver\/mark-512\.png\?v=45/)
    assert.match(manifest, /\/driver\/mark-512-maskable\.png\?v=45/)
    assert.match(manifest, /"purpose": "maskable"/)
    assert.match(webmanifest, /\/driver\/mark-192\.png\?v=45/)
    assert.match(webmanifest, /\/driver\/mark-512\.png\?v=45/)
    assert.match(webmanifest, /\/driver\/mark-512-maskable\.png\?v=45/)
    assert.match(layout, /\/driver\/manifest\.json\?v=45/)
    assert.match(layout, /\/driver\/mark-192\.png\?v=45/)
    assert.match(layout, /\/driver\/mark-180\.png\?v=45/)
    assert.doesNotMatch(manifest, /"src": "\/driver\/mark-192\.png"/)
    assert.doesNotMatch(manifest, /"src": "\/driver\/mark-512\.png"/)
    const worker = readFileSync(new URL("../../public/driver-sw.js", import.meta.url), "utf8")
    const keep = readFileSync(new URL("../components/driver-keep.tsx", import.meta.url), "utf8")
    const splash = readFileSync(new URL("../components/driver-splash.tsx", import.meta.url), "utf8")
    assert.match(worker, /\/driver\/mark-512\.png\?v=45/)
    assert.match(worker, /driver-tour/)
    assert.match(keep, /\/driver\/mark-512\.png\?v=45/)
    assert.match(splash, /brotli-mark\.png/)
    assert.match(splash, /#3c3f46/)
    assert.doesNotMatch(splash, /background:#000|backgroundColor: \"#000/)
    const maskable = pngInfo("../../public/driver/mark-512-maskable.png")
    assert.equal(maskable.width, 512)
    assert.equal(maskable.colorType, 6)
  })
})
