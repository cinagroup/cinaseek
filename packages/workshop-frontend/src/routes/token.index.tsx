import { createFileRoute } from '@tanstack/react-router'
import { OverviewPage } from '../pages/token/OverviewPage'

export const Route = createFileRoute('/token/')({ component: OverviewPage })
