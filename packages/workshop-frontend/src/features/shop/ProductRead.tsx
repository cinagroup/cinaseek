import { SHOP_API } from '@gadgets/workshop-shared/shop'
import { useEffect, useState } from 'react'
import { Package } from '@phosphor-icons/react'
import { useAuthenticatedApi } from '../../AuthContext'
import { beginAccessLogin } from '../../accessSession'
import { WorkshopButton } from '../../components/WorkshopControls'
import { useTranslation } from '../../i18n'
import { readProducts, ShopReadError } from './products'
import { ShopPending } from './ShopStatus'

type State<T> = { data: T; status: 200 } | { data?: undefined; status: number }

/** Fetch inside the authenticated shell so route preloading never reads private data. */
export const useShopRead = <T,>(resource: string, decode: (input: unknown) => T) => {
  const { authenticatedApi } = useAuthenticatedApi()
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<{
    resource: string; attempt: number; owner: typeof authenticatedApi; state: State<T>
  }>()
  useEffect(() => {
    const controller = new AbortController()
    const done = (state: State<T>) => {
      if (!controller.signal.aborted) setResult({ resource, state, attempt, owner: authenticatedApi })
    }
    void readProducts(resource, controller.signal).then(decode).then(
      data => done({ status: 200, data }),
      error => done({ status: error instanceof ShopReadError ? error.status : 502 }),
    )
    return () => controller.abort()
  }, [resource, attempt, authenticatedApi, decode])
  const current = result?.resource === resource && result.attempt === attempt && result.owner === authenticatedApi
  return { ...(current ? result.state : { status: 0, data: undefined }), retry: () => setAttempt(n => n + 1) }
}

export const ProductStatus = ({ status, retry }: { status: number; retry: () => void }) => {
  const { t } = useTranslation(['shop', 'common'])
  if (!status) return <ShopPending />
  return (
    <div role="alert" className="space-y-4 py-10 text-center text-sm text-kumo-default">
      <p>{t(status === 401 ? 'shop:expired' : status === 404 ? 'shop:productUnavailable' : 'shop:productsError')}</p>
      <WorkshopButton onClick={status === 401 ? () => beginAccessLogin() : retry}>
        {t(status === 401 ? 'shop:signIn' : 'common:actions.retry')}
      </WorkshopButton>
    </div>
  )
}

export const ProductImage = ({ item }: { item: { id: number; hasImage: boolean } }) => {
  const [failed, setFailed] = useState(false)
  return (
    <div className="flex aspect-square w-full items-center justify-center overflow-hidden rounded-xl bg-kumo-elevated ring-1 ring-kumo-line ring-inset">
      {item.hasImage && !failed ? (
        <img alt="" src={`${SHOP_API}/products/${item.id}/image`} width={384} height={384}
          loading="lazy" decoding="async" onError={() => setFailed(true)} className="size-full object-contain" />
      ) : <Package size={36} className="text-kumo-subtle" />}
    </div>
  )
}
