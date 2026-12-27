import { createFileRoute } from '@tanstack/react-router'
import { ShopCatalogPage } from '../pages/shop/ShopCatalogPage'

export const Route = createFileRoute('/shop/guides/')({
  component: () => <ShopCatalogPage section="products" />,
})
