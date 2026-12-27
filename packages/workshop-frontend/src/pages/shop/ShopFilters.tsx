import { Select } from '@cloudflare/kumo'
import { MagnifyingGlass } from '@phosphor-icons/react'
import { Link, useNavigate } from '@tanstack/react-router'
import { WorkshopButton, WorkshopInput } from '../../components/WorkshopControls'
import { optionStyle, selectStyle } from '../../features/shop/ShopCards'
import { sectionPaths, type ShopIndex, type ShopSection } from '../../features/shop/catalog'
import { type ShopSearch, validateShopSearch } from '../../features/shop/navigation'
import { legacyShopDestination } from '../../features/shop/legacyLinks'
import { useTranslation } from '../../i18n'

type FilterProps = {
  section: ShopSection
  search: ShopSearch
  index: ShopIndex
}

export const ShopFilters = ({ section, search, index }: FilterProps) => {
  const { t } = useTranslation('shop')
  const navigate = useNavigate()
  const to = sectionPaths[section]
  const categories = [...new Set(index.items
    .filter(item => section === 'all' || (section === 'products') === (item.kind === 'products'))
    .map(item => item.category))].toSorted()
  const label = (category: string) =>
    category === 'all' ? t('categories') : `${category} · ${index.ncl.classes[category] ?? ''}`

  return (
    <>
      <nav aria-label={t('title')} className="mt-6 flex items-end justify-between gap-2 border-b border-kumo-line @sm:justify-start @sm:gap-7">
        {(['all', 'products', 'services'] as const).map(key => (
          <Link key={key} to={sectionPaths[key]} search={{ q: search.q }}
            activeOptions={{ exact: true, includeSearch: false }}
            className={`-mb-px border-b-2 py-3 text-center text-[13px] text-balance @sm:text-sm font-medium transition-colors ${key === section
              ? 'border-kumo-contrast text-kumo-strong' : 'border-transparent text-kumo-subtle hover:text-kumo-default'}`}>
            {t(key)}
          </Link>
        ))}
      </nav>
      <form role="search" className="mt-5 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 @xl:grid-cols-[minmax(0,1fr)_11rem_auto]"
        onSubmit={event => {
          event.preventDefault()
          const q = String(new FormData(event.currentTarget).get('q') ?? '').trim()
          const legacy = legacyShopDestination(q)
          if (legacy) {
            void navigate(legacy)
            return
          }
          if (/^(?:[a-z][a-z0-9+.-]*:|\/)/i.test(q)) {
            const field = event.currentTarget.elements.namedItem('q')
            if (field instanceof HTMLInputElement) {
              field.setCustomValidity(t('invalidLink'))
              field.reportValidity()
            }
            return
          }
          void navigate({ to, search: validateShopSearch({ ...search, q, page: undefined }) })
        }}>
        <div className="relative col-span-2 min-w-0 @xl:col-span-1">
          <MagnifyingGlass size={17} className="pointer-events-none absolute top-1/2 left-3 z-10 -translate-y-1/2 text-kumo-subtle" />
          <WorkshopInput key={search.q ?? ''} name="q" type="search" aria-label={t('placeholder')}
            onInput={event => event.currentTarget.setCustomValidity('')}
            placeholder={t('placeholder')} maxLength={512} defaultValue={search.q} className="w-full !pl-9" />
        </div>
        <Select aria-label={t('category')} className={selectStyle}
          value={String(search.category ?? 'all')} renderValue={label}
          onValueChange={value => {
            void navigate({ to, search: validateShopSearch({ ...search, category: value, page: undefined }) })
          }}>
          {['all', ...categories].map(key => (
            <Select.Option className={optionStyle} key={key} value={key}>{label(key)}</Select.Option>
          ))}
        </Select>
        <WorkshopButton tone="primary" type="submit">{t('search')}</WorkshopButton>
      </form>
    </>
  )
}
