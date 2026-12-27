import { createFileRoute } from '@tanstack/react-router'
import { ModelDetailPage } from '../pages/token/ModelDetailPage'

export const Route = createFileRoute('/token/models/$vendor/$slug')({ component: ModelDetailPage })
