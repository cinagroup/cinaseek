import { afterEach, describe, expect, it, vi } from 'vitest'
import { readShopProduct } from '@gadgets/workshop-shared/shop'
import { productQuery, readProducts, validateProductSearch } from './products'

afterEach(() => { vi.unstubAllGlobals() })

describe('private Shop catalog', () => {
  it('separates numeric store categories from guide classes and preserves search terms', () => {
    expect(validateProductSearch({ cid: 58, price: 'desc', uid: 19 })).toEqual({ cid: 58, price: 'desc' })
    expect(validateProductSearch({ cid: '03', price: ['asc'] })).toEqual({})
    expect(productQuery({ q: '010039', price: 'desc', cid: 58, page: 2 }))
      .toBe('products?q=010039&category=58&sort=desc&page=2')
    expect(productQuery({ q: 'a&uid=2' })).toBe('products?q=a%26uid%3D2')
  })

  it('uses a same-origin, uncached GET with no redirect following', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(Response.json({ items: [], total: 0 }))
    vi.stubGlobal('fetch', fetch)
    expect(await readProducts('products', new AbortController().signal)).toEqual({ items: [], total: 0 })
    expect(fetch).toHaveBeenCalledWith('/api/shop/v1/products', expect.objectContaining({
      credentials: 'same-origin', cache: 'no-store', redirect: 'manual',
    }))
  })

  it('checks the session again on a login page or expired challenge and keeps a valid user signed in', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(new Response('<html>', { headers: { 'content-type': 'text/html' } }))
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(Response.json({}, { status: 403 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetch)
    await expect(readProducts('products', new AbortController().signal)).rejects.toMatchObject({ status: 401 })
    expect(fetch.mock.calls[1][0]).toBe('/api/session')
    await expect(readProducts('categories', new AbortController().signal)).rejects.toMatchObject({ status: 503 })
  })

  it('never substitutes another product or silently chooses conflicting variants', () => {
    const item = { id: 1, name: '毛巾', inStock: true, price: '10.00', description: '', hasImage: true }
    const sku = { key: 'sku1', label: '蓝色', inStock: false, price: '8.00' }
    expect(() => readShopProduct({ ...item, variants: [sku] }, 2)).toThrow('Invalid shop data')
    expect(() => readShopProduct({ ...item, variants: [sku, sku] }, 1)).toThrow('Invalid shop data')
    expect(readShopProduct({ ...item, cost: '1.00', variants: [{ ...sku, stock: 22 }] }, 1))
      .toEqual({ ...item, variants: [sku] })
  })
})
