import { existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { readShopRelease } from '../packages/workshop-frontend/shopRelease.ts'

/** Explicit maintenance step only. Normal builds never need a CinaShop checkout. */
export function installShopRelease(from, destination) {
  const next = readShopRelease(from)
  const previous = existsSync(destination) && readShopRelease(destination)
  if (previous && previous.manifest.equals(next.manifest)) return next.release
  const workspace = mkdtempSync(destination + '.import-')
  const stage = join(workspace, 'new')
  const backup = join(workspace, 'previous')
  try {
    mkdirSync(stage)
    for (const [name, data] of next.files) {
      const file = join(stage, name)
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(file, data)
    }
    writeFileSync(join(stage, 'manifest.json'), next.manifest)
    readShopRelease(stage)
    if (previous) renameSync(destination, backup)
    try {
      renameSync(stage, destination)
    } catch (error) {
      if (previous) renameSync(backup, destination)
      throw error
    }
    if (previous) rmSync(backup, { recursive: true })
    return next.release
  } finally {
    // Keep the only copy of the old snapshot if filesystem recovery failed.
    if (!existsSync(backup)) rmSync(workspace, { recursive: true, force: true })
  }
}

if (import.meta.main) {
  const destination = resolve(import.meta.dirname, '../packages/workshop-frontend/shop-content')
  const [mode, from] = process.argv.slice(2)
  if (mode === '--import' && from) console.log(installShopRelease(resolve(from), destination))
  else if (mode === '--check') {
    const current = readShopRelease(destination)
    if (from && current.release !== readShopRelease(resolve(from)).release) {
      throw new Error('CinaSeek is pinned to a different Shop release')
    }
    console.log(current.release)
  } else throw new Error('Usage: node scripts/shop-content.mjs --import DIRECTORY | --check [DIRECTORY]')
}
