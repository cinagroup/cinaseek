import { createFileRoute } from '@tanstack/react-router'
import { loadShopDetails } from '../features/shop/catalog'
import { ShopPending, ShopError } from '../features/shop/ShopStatus'
import { ShopDetailPage } from '../pages/shop/ShopDetailPage'

export const Route = createFileRoute('/shop/guides/$slug')({
  loader: loadShopDetails,
  pendingComponent: ShopPending,
  errorComponent: ShopError,
  component: () => <ShopDetailPage kind="products" slug={Route.useParams().slug} details={Route.useLoaderData().details} />,
})
