import { describe, expect, it } from 'vitest'
import snapshot from '../../../shop-content/index.json?raw'
import english from '../../../shop-content/locales/en.json?raw'
import traditional from '../../../shop-content/locales/zh-TW.json?raw'
import { createTranslationCache, searchShop, type ShopIndex, type ShopTranslation } from './catalog'
import { legacyShopDestination } from './legacyLinks'
import { isPublicShopPath, validateShopSearch } from './navigation'

const index: ShopIndex = JSON.parse(snapshot)

describe('public Shop', () => {
  it('keeps a failed language request stable until the user retries', async () => {
    const reads: string[] = []
    const packs: Record<'en' | 'zh-TW', ShopTranslation> = { en: JSON.parse(english), 'zh-TW': JSON.parse(traditional) }
    const { loadTranslation, retryTranslations } = createTranslationCache(async locale => {
      reads.push(locale)
      if (reads.length === 1) throw new Error('offline')
      return packs[locale]
    })
    const first = loadTranslation('en')
    await expect(first).rejects.toThrow('offline')
    expect(loadTranslation('en')).toBe(first)
    const other = loadTranslation('zh-TW')
    await expect(other).resolves.toBe(packs['zh-TW'])
    retryTranslations()
    expect(loadTranslation('zh-TW')).toBe(other)
    await expect(loadTranslation('en')).resolves.toBe(packs.en)
    expect(reads).toEqual(['en', 'zh-TW', 'en'])
  })

  it('only exposes the catalogue and its named detail paths to guests', () => {
    for (const path of ['/shop', '/shop/', '/shop/guides', '/shop/guides/towels',
      '/shop/services', '/shop/services/guides/vehicle-maintenance', '/shop/services/projects/audit']) {
      expect(isPublicShopPath(path)).toBe(true)
    }
    for (const path of ['/shopper', '/shop/products', '/shop/cart', '/shop/orders/1', '/shop/account',
      '/shop/services/private', '/shop/checkout', '/shop/support', '/shop/guides/../orders',
      '/shop/guides/a/b', '/shop/guides/%2F', '/shop/guides/a--b', '/shop/services/projects/']) {
      expect(isPublicShopPath(path)).toBe(false)
    }
  })

  it('preserves zero-padded filters, drops invalid objects and bounds pagination', () => {
    expect(validateShopSearch({ q: '010039 ', category: '01', page: '2', uid: '1' }))
      .toEqual({ q: '010039', category: '01', page: 2 })
    expect(validateShopSearch({ q: {}, category: '00', page: Infinity, origin: '//other.example' })).toEqual({})
    expect(validateShopSearch({ category: '46', q: [], page: -1, sort: 'recent' })).toEqual({})
    expect(validateShopSearch({ q: '110082', category: '11' })).toEqual({ q: 110082, category: 11 })
  })

  it('returns every shared basic number and treats reference records as guides only', () => {
    expect(searchShop(index.items, 'products', { q: 110082 }).map(x => x.slug))
      .toEqual(['space-heaters', 'electric-heating'])
    expect(searchShop(index.items, 'services', { q: '370006' })).toHaveLength(3)
    expect(searchShop(index.items, 'products', { q: '370006' })).toHaveLength(0)
    expect(searchShop(index.items, 'products', { q: '010039', category: '01' })[0].slug)
      .toBe('alkaline-earth-metals')
    expect(searchShop(index.items, 'all', { q: '海内运动毛巾' })[0].slug).toBe('towels')
    expect(searchShop(index.items, 'services', { q: '专项审计' })[0].kind).toBe('projects')
    expect(searchShop(index.items, 'products', { q: '鱼叉' })[0].referenceOnly).toBe(true)
  })

  it('prioritizes numbers, titles, aliases and then usage', () => {
    const sample = { ...index.items[0], name: 'a', aliases: [], basicNumbers: [], usage: '' }
    expect(searchShop([
      { ...sample, slug: 'usage', usage: '110082' }, { ...sample, slug: 'alias', aliases: ['110082'] },
      { ...sample, slug: 'title', name: '110082' }, { ...sample, slug: 'code', basicNumbers: ['110082'] },
    ], 'all', { q: 110082 }).map(x => x.slug)).toEqual(['code', 'title', 'alias', 'usage'])
  })

  it('translates old catalogue links without propagating arbitrary URLs, identity or redirect parameters', () => {
    expect(legacyShopDestination('https://shop.cinaseek.si/hainei/?product=towels&token=abc'))
      .toEqual({ to: '/shop/guides/$slug', params: { slug: 'towels' } })
    expect(legacyShopDestination('/hainei/?service=hydraulic-fracturing'))
      .toEqual({ to: '/shop/services/guides/$slug', params: { slug: 'hydraulic-fracturing' } })
    expect(legacyShopDestination('/hainei/?group=42#services/audit'))
      .toEqual({ to: '/shop/services/projects/$id', params: { id: 'audit' } })
    expect(legacyShopDestination('/hainei/?category=01&q=010039&sort=name&uid=17'))
      .toEqual({ to: '/shop/guides', search: { category: '01', q: '010039', sort: 'name' } })
    expect(legacyShopDestination('/hainei/?sq=370006#services'))
      .toEqual({ to: '/shop/services', search: { q: 370006 } })
    for (const bad of ['https://other.example/hainei/?product=towels', 'https://shop.cinaseek.si/login',
      '//shop.cinaseek.si/hainei/', '/hainei/?service=..%2Forders', '/hainei/#services/../account',
      'https://a@shop.cinaseek.si/hainei/', '/admin', '/pay/notify']) {
      expect(legacyShopDestination(bad)).toBeUndefined()
    }
  })
})
