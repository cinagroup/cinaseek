import { createFileRoute } from '@tanstack/react-router'
import { ModelsPage } from '../pages/token/ModelsPage'

export const Route = createFileRoute('/token/models/')({ component: ModelsPage })
