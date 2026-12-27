import { createFileRoute } from '@tanstack/react-router'
import { ProvidersPage } from '../pages/token/ProvidersPage'

export const Route = createFileRoute('/token/providers')({ component: ProvidersPage })
