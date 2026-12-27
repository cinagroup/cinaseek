import { createFileRoute, Outlet, redirect } from '@tanstack/react-router'
import { shopProductsEnabled } from '../features/shop/navigation'
import { validateProductSearch } from '../features/shop/products'

export const Route = createFileRoute('/shop/products')({
  beforeLoad: () => {
    if (!shopProductsEnabled) throw redirect({ to: '/shop', replace: true })
  },
  validateSearch: validateProductSearch,
  component: Outlet,
})
