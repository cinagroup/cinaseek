import { createFileRoute, redirect } from '@tanstack/react-router'
import { shopBuyerEnabled } from '../features/shop/navigation'
import { BuyerPage } from '../pages/shop/BuyerPage'

export const Route = createFileRoute('/shop/orders/$orderId')({
  beforeLoad: () => {
    if (!shopBuyerEnabled) throw redirect({ to: '/shop', replace: true })
  },
  component: () => <BuyerPage view="detail" reference={Route.useParams().orderId} />,
})
