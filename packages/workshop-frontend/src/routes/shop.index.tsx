import { createFileRoute } from '@tanstack/react-router'
import { ShopCatalogPage } from '../pages/shop/ShopCatalogPage'

export const Route = createFileRoute('/shop/')({
  component: () => <ShopCatalogPage section="all" />,
})
