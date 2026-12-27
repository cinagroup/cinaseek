import { createFileRoute, Outlet } from '@tanstack/react-router'
import { validateFilters } from '../features/cinatoken/catalog'

export const Route = createFileRoute('/token/models')({ validateSearch: validateFilters, component: Outlet })
