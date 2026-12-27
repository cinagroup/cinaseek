import { createFileRoute, notFound, redirect } from '@tanstack/react-router'
import { legacyShopDestination } from '../features/shop/legacyLinks'
import { shopEnabled } from '../features/shop/navigation'

/** Support bookmarks copied to the Seek origin without changing the independent storefront. */
export const Route = createFileRoute('/hainei')({
  beforeLoad: ({ location }) => {
    if (!shopEnabled) throw notFound()
    const target = legacyShopDestination(location.href)
    throw redirect({ ...(target ?? { to: '/shop' as const }), replace: true })
  },
})
