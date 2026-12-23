import { mkdir, writeFile } from "node:fs/promises"
import path from "node:path"

import { parseRoutePlans, type SavedRoute } from "@/lib/route-plan"
import { readDataText, writeDataText } from "@/lib/stored-json"
import { localDataDir, localDataPath } from "./local-data-dir.ts"

const FILE = localDataPath("route-plans.json")

export async function readRoutePlans(): Promise<Record<string, SavedRoute>> {
  try {
    return parseRoutePlans(JSON.parse(await readDataText("route-plans.json")))
  } catch {
    return {}
  }
}

export async function writeRoutePlan(day: string, plan: SavedRoute) {
  const plans = await readRoutePlans()
  plans[day] = plan
  return writePlans(plans)
}

export async function deleteRoutePlan(day: string) {
  const plans = await readRoutePlans()
  delete plans[day]
  return writePlans(plans)
}

async function writePlans(plans: Record<string, SavedRoute>) {
  const body = `${JSON.stringify(plans, null, 2)}\n`
  let localOk = false
  try {
    await mkdir(path.dirname(FILE), { recursive: true })
    await writeFile(FILE, body)
    localOk = true
  } catch {
    localOk = false
  }
  const remoteOk = await writeDataText("route-plans.json", body)
  return remoteOk || localOk
}
