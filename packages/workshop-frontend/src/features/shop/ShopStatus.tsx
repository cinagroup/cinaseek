import { Link, useRouter } from '@tanstack/react-router'
import { WorkshopButton } from '../../components/WorkshopControls'
import { retryTranslations } from './catalog'
import { useTranslation } from '../../i18n'

export const ShopPending = () => {
  const { t } = useTranslation('shop')
  return <p role="status" className="p-10 text-center text-sm text-kumo-subtle">{t('loading')}</p>
}

export const ShopError = () => {
  const { t } = useTranslation(['shop', 'common'])
  const router = useRouter()
  return (
    <div role="alert" className="space-y-4 p-10 text-center text-sm text-kumo-default">
      <p>{t('shop:unavailable')}</p>
      <WorkshopButton onClick={() => {
        retryTranslations()
        void router.invalidate({ filter: match => match.routeId.startsWith('/shop') })
      }}>{t('common:actions.retry')}</WorkshopButton>
    </div>
  )
}

export const ShopMissing = () => {
  const { t } = useTranslation('shop')
  return (
    <div className="space-y-4 p-10 text-center text-sm">
      <h1 className="text-kumo-default">{t('missing')}</h1>
      <Link to="/shop" className="text-kumo-link hover:underline">{t('backHome')}</Link>
    </div>
  )
}
