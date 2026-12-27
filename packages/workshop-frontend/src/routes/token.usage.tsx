import { createFileRoute, redirect } from '@tanstack/react-router'
import { tokenAccountEnabled } from '../features/cinatoken/navigation'
import { AccountPage } from '../pages/token/AccountPage'

export const Route = createFileRoute('/token/usage')({
  beforeLoad: () => {
    if (!tokenAccountEnabled) throw redirect({ to: '/token', replace: true })
  },
  component: () => <AccountPage view="usage" />,
})
