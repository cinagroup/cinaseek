import { shopRevision, type ShopSearch } from './navigation'

export type ShopKind = 'products' | 'services' | 'projects'
export type ShopSection = 'all' | 'products' | 'services'

export type ShopItem = {
  kind: ShopKind
  slug: string
  name: string
  category: string
  basicNumbers: string[]
  usage: string
  aliases: string[]
  referenceOnly: boolean
}

export type ShopIndex = {
  schema: 1
  language: 'zh-CN' | 'en' | 'zh-TW'
  ncl: {
    classes: Record<string, string>
    version: string
    effectiveDate: string
    copyright: string
    source: string
  }
  items: ShopItem[]
}

export type GuideDetail = { selection: string[]; specFields: string[] }
export type ProjectDetail = {
  typicalWindow: string
  deliverables: string[]
  prepare: string
  quote: string
  exclusions: string
}
type ShopDetails = { schema: 1; details: Record<string, GuideDetail | ProjectDetail> }

export const shopBase = `/shop-content/${shopRevision}`
export const imageFor = (item: ShopItem) => `${shopBase}/${item.kind}/${item.slug}.webp`

// The build pins each JSON file to the exporter's validated snapshot using Fetch integrity.
// Don't follow a login redirect or accept an HTML SPA fallback as catalogue data.
async function readContent<T extends { schema: 1 }>(file: string): Promise<T> {
  const integrity = import.meta.env.SHOP_INTEGRITY[file]
  if (!shopRevision || !integrity) throw new Error('Missing Shop release')
  const response = await fetch(`${shopBase}/${file}`, {
    credentials: 'omit', redirect: 'error', integrity, signal: AbortSignal.timeout(12_000),
  })
  if (!response.ok || response.headers.get('content-type')?.split(';')[0] !== 'application/json') {
    throw new Error('Shop content unavailable')
  }
  const data: T = await response.json()
  if (data.schema !== 1) throw new Error('Unsupported Shop release')
  return data
}

export const loadShopIndex = () => readContent<ShopIndex>('index.json')

// All details share one small static asset, loaded only on intent to open a detail.
let details: Promise<ShopDetails> | undefined
export const loadShopDetails = () => {
  details ??= readContent<ShopDetails>('details.json').catch(error => {
    details = undefined
    throw error
  })
  return details
}

export type ShopTranslation = ShopDetails & {
  sourceRevision: string
  classes: ShopIndex['ncl']['classes']
  items: Record<string, Pick<ShopItem, 'name' | 'usage' | 'aliases'>>
}
type Locale = Exclude<ShopIndex['language'], 'zh-CN'>

/** React use() needs a stable promise even on failure. A manual retry only evicts failed locales. */
export const createTranslationCache = (read: (locale: Locale) => Promise<ShopTranslation>) => {
  const translations = new Map<Locale, Promise<ShopTranslation>>()
  const failed = new Set<Locale>()
  const retryTranslations = () => {
    for (const locale of failed) translations.delete(locale)
    failed.clear()
  }
  const loadTranslation = (locale: Locale) => {
    const cached = translations.get(locale)
    if (cached) return cached
    const result = read(locale).catch(error => {
      failed.add(locale)
      throw error
    })
    translations.set(locale, result)
    return result
  }
  return { loadTranslation, retryTranslations }
}

export const { loadTranslation, retryTranslations } = createTranslationCache(
  locale => readContent<ShopTranslation>(import.meta.env.SHOP_LOCALES[locale]),
)

export const localize = (source: ShopIndex, language: Locale, copy: ShopTranslation): ShopIndex => ({
  ...source, language, ncl: { ...source.ncl, classes: copy.classes },
  items: source.items.map(item => {
    const label = copy.items[`${item.kind}/${item.slug}`]
    return { ...item, ...label, aliases: [item.name, ...item.aliases, ...label.aliases] }
  }),
})

const score = (item: ShopItem, q: string) => {
  if (!q) return 1
  if (item.basicNumbers.includes(q)) return 5
  if (item.name.toLowerCase().includes(q)) return 4
  if (item.aliases.some(a => a.toLowerCase().includes(q)) || item.slug.includes(q)) return 3
  if (item.usage.toLowerCase().includes(q)) return 2
  return 0
}

export const searchShop = (items: ShopItem[], section: ShopSection, search: ShopSearch, locale = 'zh-CN') => {
  const q = String(search.q ?? '').trim().toLowerCase()
  return items
    .filter(item => (section === 'all' || (section === 'products') === (item.kind === 'products')) &&
      (!search.category || item.category === String(search.category)))
    .map(item => ({ item, rank: score(item, q) }))
    .filter(({ rank }) => rank > 0)
    .toSorted((a, b) => b.rank - a.rank ||
      (search.sort === 'name' ? a.item.name.localeCompare(b.item.name, locale) : 0))
    .map(({ item }) => item)
}

export const sectionPaths = {
  all: '/shop', products: '/shop/guides', services: '/shop/services',
} as const
