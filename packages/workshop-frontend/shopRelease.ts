import { createHash } from 'node:crypto'
import { lstatSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const revisionOf = (hashes: Record<string, string>) =>
  createHash('sha256').update(JSON.stringify(hashes) + '\n').digest('hex').slice(0, 20)

function check(condition: unknown, reason: string): asserts condition {
  if (!condition) throw new Error('Invalid Shop release: ' + reason)
}

const nonempty = (field: unknown): field is string => typeof field === 'string' && !!field.trim()
const strings = (value: unknown): value is string[] => Array.isArray(value) && value.every(nonempty)
const fields = (value: object) => Object.keys(value).toSorted().join()

/** Read, verify and pin the same bytes for the offline importer, Vite and local checks. */
export function readShopRelease(directory: string) {
  check(lstatSync(directory).isDirectory(), 'directory')
  const read = (name: string) => {
    const path = join(directory, name)
    check(lstatSync(path).isFile(), name)
    return readFileSync(path)
  }
  const manifest = read('manifest.json')
  const { schema, revision, release, language, hashes, counts, nclVersion, effectiveDate } = JSON.parse(manifest.toString())
  check(schema === 2 && language === 'zh-CN' && release === revisionOf(hashes), 'manifest')
  const files = new Map<string, Buffer>()
  const source: Record<string, string> = {}
  for (const [name, hash] of Object.entries(hashes)) {
    check(/^(?:(?:index|details|locales\/(?:en|zh-TW))\.json|(?:products|services)\/[a-z0-9]+(?:-[a-z0-9]+)*\.webp)$/.test(name), name)
    if (name.includes('/')) check(lstatSync(join(directory, name.split('/')[0])).isDirectory(), name)
    const bytes = read(name)
    check(typeof hash === 'string' && createHash('sha256').update(bytes).digest('hex') === hash,
      'checksum mismatch for ' + name)
    if (!name.startsWith('locales/')) source[name] = hash
    files.set(name, bytes)
  }
  check(revision === revisionOf(source), 'source revision')
  const json = (name: string) => {
    const data = files.get(name)
    check(data, 'missing ' + name)
    const parsed = JSON.parse(data.toString())
    check(parsed.schema === 1, name)
    return parsed
  }
  const index = json('index.json')
  const { details } = json('details.json')
  check(index.language === language && index.ncl.version === nclVersion &&
    index.ncl.effectiveDate === effectiveDate && Object.keys(index.ncl.classes).length === 45, 'index')
  const keys = new Set<string>()
  const needsAliases = new Set<string>()
  const totals = { products: 0, services: 0, projects: 0 }
  for (const item of index.items) {
    const { kind, slug } = item
    check(kind === 'products' || kind === 'services' || kind === 'projects', 'kind')
    const key = kind + '/' + slug
    check(/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) && !keys.has(key) && Object.hasOwn(details, key), key)
    check(fields(item) === 'aliases,basicNumbers,category,kind,name,referenceOnly,slug,usage' &&
      nonempty(item.name) && nonempty(item.usage) && strings(item.aliases) && typeof item.referenceOnly === 'boolean' &&
      /^\d{2}$/.test(item.category) && nonempty(index.ncl.classes[item.category]) &&
      (Number(item.category) <= 34) === (kind === 'products') &&
      strings(item.basicNumbers) && item.basicNumbers.every((n: string) => /^\d{6}$/.test(n) && n.startsWith(item.category)), key)
    if (item.aliases.length) needsAliases.add(key)
    const detail = details[key]
    if (kind === 'projects') {
      check(fields(detail) === 'deliverables,exclusions,prepare,quote,typicalWindow' &&
        strings(detail.deliverables) && detail.deliverables.length > 0 &&
        [detail.exclusions, detail.prepare, detail.quote, detail.typicalWindow].every(nonempty), key)
    } else {
      check(files.has(key + '.webp') && fields(detail) === 'selection,specFields' &&
        strings(detail.selection) && detail.selection.length > 0 && strings(detail.specFields) &&
        (detail.specFields.length === 0) === item.referenceOnly, key)
    }
    keys.add(key)
    totals[kind as keyof typeof totals]++
  }
  check(Object.entries(totals).every(([kind, n]) => n === counts[kind]) &&
    keys.size === Object.keys(details).length && files.size === 4 + totals.products + totals.services, 'counts')
  for (const locale of ['en', 'zh-TW']) {
    const copy = json('locales/' + locale + '.json')
    check(fields(copy) === 'classes,details,items,schema,sourceRevision' &&
      copy.sourceRevision === revision && Object.keys(copy.classes).length === 45 &&
      Object.keys(index.ncl.classes).every(code => copy.classes[code]?.trim()), locale)
    check(Object.keys(copy.items).length === keys.size && Object.keys(copy.details).length === keys.size, locale)
    for (const key of keys) {
      const item = copy.items[key]
      const translated = copy.details[key]
      check(nonempty(item?.name) && nonempty(item.usage) && strings(item.aliases) &&
        (!needsAliases.has(key) || item.aliases.length > 0) && fields(item) === 'aliases,name,usage', locale + '/' + key)
      check(translated && Object.keys(translated).length === Object.keys(details[key]).length &&
        Object.entries(details[key]).every(([field, value]) => {
          const text = translated[field]
          return Array.isArray(value)
            ? strings(text) && text.length === value.length
            : nonempty(text)
        }), locale + '/' + key)
    }
  }
  // Avoid dropping untracked extras when replacing an existing snapshot.
  const entries = readdirSync(directory, { recursive: true, withFileTypes: true })
  check(entries.every(entry => entry.isFile() || entry.isDirectory()) &&
    entries.filter(entry => entry.isFile()).length === files.size + 1, 'unexpected files')
  return { manifest, files, release: String(release), revision: String(revision) }
}
