import { SHOP_API, SHOP_MAX_PAGE, type ProductQuery } from '@gadgets/workshop-shared/shop'
import { probeAccessSession } from '../../accessSession'

export const validateProductSearch = (input: Record<string, unknown>): { cid?: number; price?: 'asc' | 'desc' } => {
  const cid = typeof input.cid === 'number' ? input.cid : 0
  return {
    ...(Number.isInteger(cid) && cid > 0 && cid <= 2_147_483_647 && { cid }),
    ...((input.price === 'asc' || input.price === 'desc') && { price: input.price }),
  }
}

export const productQuery = (input: { q?: string | number; page?: number; cid?: number; price?: ProductQuery['sort'] }) => {
  const filters = new URLSearchParams()
  if (input.q !== undefined) filters.set('q', String(input.q))
  if (input.cid) filters.set('category', String(input.cid))
  if (input.price) filters.set('sort', input.price)
  if (input.page && input.page > 1) filters.set('page', String(Math.min(input.page, SHOP_MAX_PAGE)))
  return filters.size ? `products?${filters}` : 'products'
}

export class ShopReadError extends Error {
  constructor(readonly status: number) {
    super('Shop request failed')
  }
}

export const readProducts = async (resource: string, signal: AbortSignal): Promise<unknown> => {
  const response = await fetch(`${SHOP_API}/${resource}`, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(12_000)]),
    credentials: 'same-origin', cache: 'no-store', redirect: 'manual',
    headers: { accept: 'application/json', 'x-requested-with': 'XMLHttpRequest' },
  })
  const json = response.headers.get('content-type')?.split(';')[0] === 'application/json'
  if (response.status === 401 || response.status === 403 || response.type === 'opaqueredirect' || !json) {
    if (signal.aborted) throw new ShopReadError(0)
    const session = await probeAccessSession()
    throw new ShopReadError(session === 'guest' ? 401 : 503)
  }
  if (!response.ok) throw new ShopReadError(response.status)
  return response.json()
}
