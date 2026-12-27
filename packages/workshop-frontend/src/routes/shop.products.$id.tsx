import { createFileRoute } from '@tanstack/react-router'
import { ProductPage } from '../pages/shop/ProductPage'

export const Route = createFileRoute('/shop/products/$id')({
  component: () => <ProductPage id={Route.useParams().id} />,
})
