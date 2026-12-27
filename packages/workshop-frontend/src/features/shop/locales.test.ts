import { describe, expect, it } from 'vitest'
import snapshot from '../../../shop-content/index.json?raw'
import sourceDetails from '../../../shop-content/details.json?raw'
import release from '../../../shop-content/manifest.json?raw'
import english from '../../../shop-content/locales/en.json?raw'
import traditional from '../../../shop-content/locales/zh-TW.json?raw'
import en from '../../i18n/resources/en'
import zhCN from '../../i18n/resources/zh-CN'
import zhTW from '../../i18n/resources/zh-TW'
import { localize, searchShop, type ShopIndex, type ShopTranslation } from './catalog'

const index: ShopIndex = JSON.parse(snapshot)
const source: ShopTranslation['details'] = JSON.parse(sourceDetails).details

describe.each([['en', english], ['zh-TW', traditional]] as const)('Shop guide language %s', (locale, raw) => {
  const copy: ShopTranslation = JSON.parse(raw)
  const localized = localize(index, locale, copy)
  it('covers the pinned release, all classifications and all details', () => {
    expect(copy.sourceRevision).toEqual(JSON.parse(release).revision)
    expect(Object.keys(copy.classes).toSorted()).toEqual(Object.keys(index.ncl.classes).toSorted())
    expect(Object.values(copy.classes).every(label => label.trim())).toBe(true)
    expect(Object.keys(copy.items).toSorted()).toEqual(Object.keys(source).toSorted())
    expect(Object.keys(copy.details).toSorted()).toEqual(Object.keys(source).toSorted())
    expect(/\p{Script=Han}/u.test(raw)).toBe(locale === 'zh-TW')
    for (const item of index.items) {
      const { aliases } = copy.items[item.kind + '/' + item.slug]
      expect(aliases.every(alias => alias.trim())).toBe(true)
      expect(aliases.length).toBeGreaterThanOrEqual(Math.min(1, item.aliases.length))
    }
    for (const item of localized.items) {
      const key = item.kind + '/' + item.slug
      expect(item.name.trim() && item.usage.trim()).toBeTruthy()
      const details = copy.details[key]
      expect(Object.keys(details).toSorted()).toEqual(Object.keys(source[key]).toSorted())
      expect('selection' in details ? details.selection : details.deliverables).toHaveLength(3)
      const specifications = 'specFields' in details ? details.specFields : []
      expect(specifications).toHaveLength(item.kind === 'projects' || item.referenceOnly ? 0 : 3)
      expect(Object.values(details).flat().every(value => typeof value === 'string' && value.trim())).toBe(true)
    }
  })

  it('matches translated names, source names and numbers without changing identifiers', () => {
    for (const q of [locale === 'en' ? 'Towels' : '海內運動毛巾', '海内运动毛巾', '240072']) {
      expect(searchShop(localized.items, 'products', { q })[0].slug).toBe('towels')
    }
    expect(searchShop(localized.items, 'all', { q: 110082 })).toHaveLength(2)
    expect(searchShop(localized.items, 'all', { q: 370006 })).toHaveLength(3)
    expect(localized.items.filter(i => i.referenceOnly)).toHaveLength(3)
    expect(index.items[0].name).toBe('毛巾')
    const queries = locale === 'en'
      ? { microfibre: 'towels', 'Espresso machine': 'coffee-makers' }
      : { 髮夾: 'hair-clips', 刮鬍刀: 'razors' }
    for (const [q, slug] of Object.entries(queries)) {
      expect(searchShop(localized.items, 'products', { q })[0].slug).toBe(slug)
    }
  })
})

const shopLabels = ({ shop, buyer, shell }: typeof zhCN) => ({
  ...Object.fromEntries(Object.entries(shell.nav).filter(([key]) => key.startsWith('shop'))),
  ...Object.fromEntries(Object.entries(shop).map(([key, label]) => ['shop.' + key, label])),
  ...Object.fromEntries(Object.entries(buyer).map(([key, label]) => ['buyer.' + key, label])),
})
const placeholders = (label: string) => (label.match(/\{\{.*?\}\}/g) ?? []).toSorted()

it.each([en, zhTW])('keeps Shop navigation, UI labels and all interpolation variables in sync %#', language => {
  const sourceLabels = shopLabels(zhCN)
  const labels = shopLabels(language)
  expect(Object.keys(labels).toSorted()).toEqual(Object.keys(sourceLabels).toSorted())
  for (const [key, label] of Object.entries(labels)) {
    expect(label.trim()).toBeTruthy()
    expect(placeholders(label)).toEqual(placeholders(sourceLabels[key]))
  }
})
