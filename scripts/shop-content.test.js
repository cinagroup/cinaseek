import { strict as assert } from 'node:assert'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import test from 'node:test'
import { readShopRelease } from '../packages/workshop-frontend/shopRelease.ts'
import { installShopRelease } from './shop-content.mjs'

const source = resolve(import.meta.dirname, '../packages/workshop-frontend/shop-content')
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'seek-release-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const pin = join(root, 'current')
  const candidate = join(root, 'incoming')
  const initial = installShopRelease(source, pin)
  assert.equal(installShopRelease(source, candidate), initial)
  return { candidate, pin, initial }
}

// Model an editorial update where only the English copy and its checksum changed.
function update(candidate, edit) {
  const file = 'locales/en.json'
  const copy = JSON.parse(readFileSync(join(candidate, file), 'utf8'))
  edit(copy)
  const data = JSON.stringify(copy)
  writeFileSync(join(candidate, file), data)
  const manifest = JSON.parse(readFileSync(join(candidate, 'manifest.json'), 'utf8'))
  manifest.hashes[file] = digest(data)
  manifest.release = digest(JSON.stringify(manifest.hashes) + '\n').slice(0, 20)
  writeFileSync(join(candidate, 'manifest.json'), JSON.stringify(manifest))
  return manifest.release
}

test('a translation-only release can be installed, checked and rolled back offline', t => {
  const { candidate, pin, initial } = fixture(t)
  const next = update(candidate, copy => { copy.items['products/towels'].name = 'Test towels' })
  assert.notEqual(next, initial)
  assert.equal(readShopRelease(candidate).revision, readShopRelease(pin).revision)
  assert.equal(installShopRelease(candidate, pin), next)
  assert.equal(installShopRelease(candidate, pin), next)
  assert.equal(readShopRelease(pin).release, next)
  assert.equal(installShopRelease(source, pin), initial)
  assert.equal(readShopRelease(pin).release, initial)
})

test('a damaged file, an extra file or invalid copy leaves the previous release intact', t => {
  const { candidate, pin, initial } = fixture(t)
  const fail = () => {
    assert.throws(() => installShopRelease(candidate, pin), /Invalid Shop release/)
    assert.equal(readShopRelease(pin).release, initial)
  }
  const extra = join(candidate, 'unrelated.txt')
  writeFileSync(extra, 'unrelated')
  fail()
  rmSync(extra)
  update(candidate, copy => { copy.items['products/towels'].aliases = [null] })
  fail()
  update(candidate, copy => {
    copy.items['products/towels'].aliases = ['Towel']
    copy.sourceRevision = 'stale'
  })
  fail()
  update(candidate, copy => {
    copy.sourceRevision = readShopRelease(pin).revision
    copy.details['products/towels'].specFields.pop()
  })
  fail()
  writeFileSync(join(candidate, 'locales/en.json'), '{}')
  fail()
})
