export const shopRevision = import.meta.env.SHOP_REVISION
export const shopEnabled = Boolean(shopRevision)
export const shopProductsEnabled = shopEnabled && import.meta.env.VITE_CF_ACCESS_MODE === 'true' &&
  import.meta.env.VITE_SHOP_PRODUCTS_ENABLED === 'true'

export const shopBuyerEnabled = shopProductsEnabled && import.meta.env.VITE_SHOP_BUYER_ENABLED === 'true'

export const buyerLinks = [
  { to: '/shop/cart', label: 'nav.shopCart' },
  { to: '/shop/orders', label: 'nav.shopOrders' },
  { to: '/shop/support/refunds', label: 'nav.shopRefunds' },
  { to: '/shop/account', label: 'nav.shopAccount' },
] as const

export const productLink = { to: '/shop/products', label: 'nav.shopProducts' } as const

export const shopLinks = [
  { to: '/shop', label: 'nav.shop' },
  { to: '/shop/guides', label: 'nav.shopGuides' },
  { to: '/shop/services', label: 'nav.shopServices' },
  ...(shopProductsEnabled ? [productLink] : []),
  ...(shopBuyerEnabled ? buyerLinks : []),
] as const

/** Match only public content paths, excluding private routes that share this layout. */
export const isPublicShopPath = (pathname: string) =>
  /^\/shop(?:\/(?:guides|services)|\/(?:guides|services\/(?:guides|projects))\/[a-z0-9]+(?:-[a-z0-9]+)*)?\/?$/.test(pathname)

export type ShopSearch = {
  q?: string | number
  category?: string | number
  sort?: 'name'
  page?: number
  origin?: 'all'
}

const text = (v: unknown) => typeof v === 'string' || typeof v === 'number' ? String(v).trim() : ''

/** Preserve zero-padded NCL strings alongside numbers decoded by TanStack's search parser. */
export const validateShopSearch = (input: Record<string, unknown>): ShopSearch => {
  const q = text(input.q).slice(0, 96)
  const category = text(input.category)
  const page = Number(text(input.page))
  return {
    ...(q && { q: /^[1-9]\d{5}$/.test(q) ? Number(q) : q }),
    ...(input.sort === 'name' && { sort: 'name' as const }),
    ...(/^(?:0[1-9]|[1-3]\d|4[0-5])$/.test(category) && {
      category: category.startsWith('0') ? category : Number(category),
    }),
    ...(Number.isSafeInteger(page) && page > 1 && { page }),
    ...(input.origin === 'all' && { origin: 'all' as const }),
  }
}
