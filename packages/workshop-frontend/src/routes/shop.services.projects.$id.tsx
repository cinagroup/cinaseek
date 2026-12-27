import { createFileRoute } from '@tanstack/react-router'
import { loadShopDetails } from '../features/shop/catalog'
import { ShopPending, ShopError } from '../features/shop/ShopStatus'
import { ShopDetailPage } from '../pages/shop/ShopDetailPage'

export const Route = createFileRoute('/shop/services/projects/$id')({
  loader: loadShopDetails,
  pendingComponent: ShopPending,
  errorComponent: ShopError,
  component: () => <ShopDetailPage kind="projects" slug={Route.useParams().id} details={Route.useLoaderData().details} />,
})
