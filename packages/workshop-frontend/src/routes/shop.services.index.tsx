import { createFileRoute } from '@tanstack/react-router'
import { ShopCatalogPage } from '../pages/shop/ShopCatalogPage'

export const Route = createFileRoute('/shop/services/')({
  component: () => <ShopCatalogPage section="services" />,
})
