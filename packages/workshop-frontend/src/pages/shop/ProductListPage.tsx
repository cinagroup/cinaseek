import { Select } from '@cloudflare/kumo'
import { Link, useNavigate, useSearch } from '@tanstack/react-router'
import { readShopCategories, readShopPage, SHOP_MAX_PAGE, SHOP_PAGE_SIZE } from '@gadgets/workshop-shared/shop'
import { WorkshopButton, WorkshopInput } from '../../components/WorkshopControls'
import { shopBuyerEnabled } from '../../features/shop/navigation'
import { optionStyle, selectStyle, StoreLink } from '../../features/shop/ShopCards'
import { ProductImage, ProductStatus, useShopRead } from '../../features/shop/ProductRead'
import { productQuery } from '../../features/shop/products'
import { useTranslation } from '../../i18n'
import { useDocumentTitle } from '../../useDocumentTitle'

const to = '/shop/products'

export const ProductListPage = () => {
  const { t } = useTranslation('shop')
  const navigate = useNavigate()
  const { q, page, cid, price } = useSearch({ from: '/shop/products' })
  const filters = { q, cid, price }
  const current = Math.min(page ?? 1, SHOP_MAX_PAGE)
  const categories = useShopRead('categories', readShopCategories)
  const products = useShopRead(productQuery({ ...filters, page: current }), readShopPage)
  const pages = Math.min(SHOP_MAX_PAGE, Math.ceil((products.data?.total ?? 0) / SHOP_PAGE_SIZE))
  const order = { default: t('defaultSort'), asc: t('lowFirst'), desc: t('highFirst') }
  useDocumentTitle(t('merchandise'))

  return (
    <div className="@container mx-auto w-full max-w-[1140px] px-4 py-7 text-kumo-default sm:px-8 md:py-10 lg:px-12">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight text-kumo-strong sm:text-[28px]">{t('merchandise')}</h1>
        <StoreLink />
      </header>
      <p className="mt-2 text-sm leading-6 text-kumo-subtle">{t(shopBuyerEnabled ? 'purchaseNote' : 'retailNote')}</p>
      <form role="search" className="mt-6 grid grid-cols-2 gap-2 @2xl:grid-cols-[minmax(0,1fr)_10rem_10rem_auto]"
        onSubmit={event => {
          event.preventDefault()
          const term = String(new FormData(event.currentTarget).get('term') ?? '').trim()
          void navigate({ to, search: { ...filters, q: term || undefined } })
        }}>
        <WorkshopInput key={q ?? ''} type="search" name="term" defaultValue={q} aria-label={t('searchProducts')}
          className="col-span-2 min-w-0 @2xl:col-span-1" placeholder={t('searchProducts')} maxLength={96} />
        <Select aria-label={t('category')} className={selectStyle} value={String(cid ?? 'all')}
          renderValue={value => categories.data?.find(row => String(row.id) === value)?.name ?? t('categories')}
          onValueChange={value => void navigate({ to, search: {
            ...filters, cid: value === 'all' ? undefined : Number(value),
          } })}>
          <Select.Option value="all">{t('categories')}</Select.Option>
          {categories.data?.map(row => (
            <Select.Option className={optionStyle} key={row.id} value={String(row.id)}>{'　'.repeat(row.depth)}{row.name}</Select.Option>
          ))}
        </Select>
        <Select aria-label={t('sortProducts')} className={selectStyle} value={price ?? 'default'}
          renderValue={() => order[price ?? 'default']}
          onValueChange={value => void navigate({ to, search: {
            ...filters, price: value === 'asc' || value === 'desc' ? value : undefined,
          } })}>
          {Object.entries(order).map(([key, label]) => <Select.Option key={key} value={key}>{label}</Select.Option>)}
        </Select>
        <WorkshopButton className="col-span-2 !w-full @2xl:col-span-1" type="submit" tone="primary">{t('search')}</WorkshopButton>
      </form>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-sm text-kumo-subtle">
        <span role="status">{products.data && (products.data.total === 1 ? t('resultOne') : t('results', { total: products.data.total }))}</span>
        {(q !== undefined || cid || price || page) && <Link to={to} className="hover:underline">{t('reset')}</Link>}
      </div>
      {categories.status >= 400 && <ProductStatus {...categories} />}
      {!products.data ? <ProductStatus {...products} /> : products.data.items.length === 0 ? (
        <p className="py-12 text-center text-sm text-kumo-subtle">{t('empty')}</p>
      ) : (
        <div className="mt-5 grid grid-cols-2 gap-x-4 gap-y-7 @lg:grid-cols-3 @3xl:grid-cols-4">
          {products.data.items.map(item => (
            <Link key={item.id} to="/shop/products/$id" params={{ id: String(item.id) }} search={{ ...filters, page }}
              className="group min-w-0 rounded-xl focus-visible:outline-kumo-ring">
              <ProductImage item={item} />
              <h2 className="mt-3 line-clamp-2 text-sm font-medium wrap-anywhere text-kumo-strong group-hover:underline">{item.name}</h2>
              <div className="mt-1 flex flex-wrap items-baseline justify-between gap-1 text-sm">
                <span className="font-medium tabular-nums">¥{item.price}</span>
                <span className="text-xs text-kumo-subtle">{t(item.inStock ? 'inStock' : 'soldOut')}</span>
              </div>
            </Link>
          ))}
        </div>
      )}
      {pages > 1 && (
        <nav className="mt-8 flex flex-wrap items-center justify-center gap-3 text-sm sm:gap-5" aria-label={t('merchandise')}>
          <Link to={to} disabled={current === 1} search={{ ...filters, page: current > 2 ? current - 1 : undefined }}
            className="rounded-lg border border-kumo-line px-3 py-2 hover:bg-kumo-tint aria-disabled:opacity-40">{t('previous')}</Link>
          <span className="text-xs text-kumo-subtle">{t('page', { current, total: pages })}</span>
          <Link to={to} disabled={current >= pages} search={{ ...filters, page: current + 1 }}
            className="rounded-lg border border-kumo-line px-3 py-2 hover:bg-kumo-tint aria-disabled:opacity-40">{t('next')}</Link>
        </nav>
      )}
    </div>
  )
}
