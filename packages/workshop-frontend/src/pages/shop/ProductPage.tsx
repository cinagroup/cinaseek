import { useCallback, useState } from 'react'
import { Link, useSearch } from '@tanstack/react-router'
import { ArrowLeft } from '@phosphor-icons/react'
import { shopBuyerEnabled } from '../../features/shop/navigation'
import { BuyerBoundary } from '../../features/shop/BuyerSession'
import { AddProduct } from './Cart'
import { StoreLink } from '../../features/shop/ShopCards'
import { readShopProduct } from '@gadgets/workshop-shared/shop'
import { ProductImage, ProductStatus, useShopRead } from '../../features/shop/ProductRead'
import { useTranslation } from '../../i18n'
import { useDocumentTitle } from '../../useDocumentTitle'

const Product = ({ id }: { id: number }) => {
  const { t } = useTranslation('shop')
  const decode = useCallback((value: unknown) => readShopProduct(value, id), [id])
  const result = useShopRead(`products/${id}`, decode)
  const [key, select] = useState<string>()
  const item = result.data
  useDocumentTitle(item?.name ?? t('merchandise'))
  if (!item) return <ProductStatus {...result} />
  const variant = item.variants.length === 1 ? item.variants[0] : item.variants.find(row => row.key === key)

  return (
    <div className="mt-6 grid items-start gap-7 @2xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <ProductImage item={item} />
      <section className="min-w-0 space-y-5 wrap-anywhere">
        <h1 className="text-2xl font-semibold text-kumo-strong">{item.name}</h1>
        {item.description && <p className="text-sm leading-6">{item.description}</p>}
        <div aria-live="polite" className="flex items-center gap-3">
          <span className="text-xl font-semibold tabular-nums">¥{(variant ?? item).price}</span>
          <span className="text-sm text-kumo-subtle">{t((variant ?? item).inStock ? 'inStock' : 'soldOut')}</span>
        </div>
        {item.variants.length > 0 && (
          <fieldset className="min-w-0">
            <legend className="mb-3 text-sm font-medium">{t('options')}</legend>
            <div className="flex max-h-72 flex-wrap gap-2 overflow-y-auto p-0.5">
              {item.variants.map(row => (
                <button key={row.key} type="button" aria-pressed={variant?.key === row.key} onClick={() => select(row.key)}
                  className="min-w-0 cursor-pointer rounded-lg border border-kumo-line px-3 py-2 text-sm hover:bg-kumo-tint aria-pressed:border-kumo-contrast aria-pressed:bg-kumo-tint">
                  {row.label} · ¥{row.price}{!row.inStock && ` · ${t('soldOut')}`}
                </button>
              ))}
            </div>
          </fieldset>
        )}
        {shopBuyerEnabled && item.variants.length > 0 ? <BuyerBoundary>
          <AddProduct key={variant?.key} productId={id} sku={variant?.key} available={!!variant?.inStock} />
        </BuyerBoundary> : <p className="border-t border-kumo-line pt-5 text-xs leading-5 text-kumo-subtle">{t('retailNote')}</p>}
        <StoreLink productId={id} />
      </section>
    </div>
  )
}

export const ProductPage = ({ id }: { id: string }) => {
  const { t } = useTranslation('shop')
  const search = useSearch({ from: '/shop/products' })
  return (
    <article className="@container mx-auto w-full max-w-[1080px] px-5 py-7 text-kumo-default sm:px-8 md:py-10 lg:px-12">
      <Link to="/shop/products" search={search} className="inline-flex items-center gap-2 text-sm text-kumo-subtle hover:text-kumo-default">
        <ArrowLeft size={16} /> {t('backProducts')}
      </Link>
      {/^[1-9]\d{0,9}$/.test(id) && Number(id) <= 2_147_483_647
        ? <Product key={id} id={Number(id)} />
        : <p role="alert" className="mt-6 text-sm">{t('productUnavailable')}</p>}
    </article>
  )
}
