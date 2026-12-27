import { createFileRoute } from '@tanstack/react-router'
import { loadShopDetails } from '../features/shop/catalog'
import { ShopPending, ShopError } from '../features/shop/ShopStatus'
import { ShopDetailPage } from '../pages/shop/ShopDetailPage'

export const Route = createFileRoute('/shop/services/guides/$slug')({
  loader: loadShopDetails,
  pendingComponent: ShopPending,
  errorComponent: ShopError,
  component: () => <ShopDetailPage kind="services" slug={Route.useParams().slug} details={Route.useLoaderData().details} />,
})
