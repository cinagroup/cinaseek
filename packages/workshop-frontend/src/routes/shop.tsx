import { Suspense } from 'react'
import { createFileRoute, Outlet, redirect } from '@tanstack/react-router'
import { shopEnabled, validateShopSearch } from '../features/shop/navigation'
import { loadShopIndex } from '../features/shop/catalog'
import { ShopError, ShopPending } from '../features/shop/ShopStatus'

export const Route = createFileRoute('/shop')({
  beforeLoad: () => {
    if (!shopEnabled) throw redirect({ to: '/', replace: true })
  },
  validateSearch: validateShopSearch,
  loader: loadShopIndex,
  staleTime: Infinity,
  preloadStaleTime: Infinity,
  component: () => <Suspense fallback={<ShopPending />}><Outlet /></Suspense>,
  pendingComponent: ShopPending,
  errorComponent: ShopError,
})
