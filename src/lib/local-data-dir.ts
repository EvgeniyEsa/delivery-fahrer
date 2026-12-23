import { existsSync } from "node:fs"
import path from "node:path"

function siblingOrInside(cwd: string, name: string) {
  const inside = path.join(cwd, name)
  if (existsSync(inside)) return inside
  const beside = path.resolve(cwd, "..", name)
  if (existsSync(beside)) return beside
  return inside
}

export function localDataDir(cwd = process.cwd()) {
  return siblingOrInside(cwd, "data")
}

export function localNotesDir(cwd = process.cwd()) {
  return siblingOrInside(cwd, "notes")
}

export function localDataPath(name: string, cwd = process.cwd()) {
  return path.join(localDataDir(cwd), name)
}
