import { createFileRoute, Outlet, notFound } from '@tanstack/react-router'
import { tokenEnabled } from '../features/cinatoken/navigation'

export const Route = createFileRoute('/token')({
  beforeLoad: () => {
    if (!tokenEnabled) throw notFound()
  },
  component: Outlet,
})
