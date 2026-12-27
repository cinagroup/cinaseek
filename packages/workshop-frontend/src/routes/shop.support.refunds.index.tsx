import { createFileRoute, redirect } from '@tanstack/react-router'
import { shopBuyerEnabled } from '../features/shop/navigation'
import { BuyerPage } from '../pages/shop/BuyerPage'

export const Route = createFileRoute('/shop/support/refunds/')({
  beforeLoad: () => {
    if (!shopBuyerEnabled) throw redirect({ to: '/shop', replace: true })
  },
  component: () => <BuyerPage view="refunds" />,
})
