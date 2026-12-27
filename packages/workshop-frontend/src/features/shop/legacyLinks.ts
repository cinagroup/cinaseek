import { validateShopSearch } from './navigation'

const store = 'https://shop.cinaseek.si'
const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

/** Translate known Hainei links, discarding login, referral and payment parameters. */
export const legacyShopDestination = (value: string) => {
  if (!value.startsWith('/hainei') && !value.startsWith('https://')) return
  if (!URL.canParse(value, store)) return
  const url = new URL(value, store)
  if ((url.origin !== store && url.origin !== 'https://shop.cinaseek.ai') || url.username ||
    url.password || !/^\/hainei\/?$/.test(url.pathname)) return

  const params = url.searchParams
  const product = params.get('product')
  const service = params.get('service')
  if (product && service) return
  if (product && slug.test(product)) return { to: '/shop/guides/$slug', params: { slug: product } } as const
  if (service && slug.test(service)) return { to: '/shop/services/guides/$slug', params: { slug: service } } as const
  if (params.has('product') || params.has('service')) return

  const project = /^#services\/([a-z0-9-]+)$/.exec(url.hash)?.[1]
  if (project && slug.test(project)) return { to: '/shop/services/projects/$id', params: { id: project } } as const
  if (url.hash && url.hash !== '#services') return
  const services = url.hash === '#services' || params.has('sq') || params.has('group')
  const category = params.get(services ? 'group' : 'category')
  const search = validateShopSearch({
    q: params.get(services ? 'sq' : 'q'),
    category: category && (Number(category) > 34) === services ? category : undefined,
    sort: params.get('sort'),
  })
  return { to: services ? '/shop/services' : '/shop/guides', search } as const
}
