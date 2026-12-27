import { createFileRoute } from '@tanstack/react-router'
import { ProductListPage } from '../pages/shop/ProductListPage'

export const Route = createFileRoute('/shop/products/')({
  component: ProductListPage,
})
