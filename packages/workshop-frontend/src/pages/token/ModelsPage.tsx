import { useState, type ReactNode } from 'react'
import { Select } from '@cloudflare/kumo'
import { Link, useNavigate, useSearch } from '@tanstack/react-router'
import { MagnifyingGlass } from '@phosphor-icons/react'
import { WorkshopButton, WorkshopInput } from '../../components/WorkshopControls'
import { CatalogLayout } from '../../features/cinatoken/CatalogLayout'
import { ModelCard } from '../../features/cinatoken/ModelCard'
import { kinds, matchingModels, type Catalog } from '../../features/cinatoken/catalog'
import { useTranslation } from '../../i18n'

const to = '/token/models'
const ModelList = ({ catalog, refresh }: { catalog: Catalog; refresh: ReactNode }) => {
  const { t } = useTranslation('token')
  const navigate = useNavigate()
  const filters = useSearch({ from: to })
  const vendors = [...new Set(catalog.models.map((item) => item.vendor))].toSorted()
  const models = matchingModels(catalog.models, filters)
  const [visible, setVisible] = useState(24)
  const change = (next: typeof filters) => {
    setVisible(24)
    void navigate({ to, search: next, replace: true, resetScroll: false })
  }
  return (
    <>
      <div
        role="search"
        className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 @xl:grid-cols-[minmax(0,1fr)_minmax(10rem,25%)_auto]"
      >
        <div className="relative col-span-2 min-w-0 @xl:col-span-1">
          <MagnifyingGlass
            size={16}
            className="pointer-events-none absolute top-2.5 left-3 z-10 text-kumo-subtle"
          />
          <WorkshopInput
            type="search"
            placeholder={t('search')}
            aria-label={t('search')}
            className="w-full !pl-9"
            value={filters.q ?? ''}
            maxLength={96}
            onChange={(event) => change({ ...filters, q: event.target.value || undefined })}
          />
        </div>
        <Select
          aria-label={t('any')}
          value={filters.vendor ? 'v:' + filters.vendor : 'all'}
          renderValue={() => filters.vendor ?? t('any')}
          className="!h-9 !w-full min-w-0 [&>span]:truncate"
          onValueChange={(value) =>
            change({ ...filters, vendor: value && value !== 'all' ? String(value).slice(2) : undefined })
          }
        >
          <Select.Option value="all">{t('any')}</Select.Option>
          {vendors.map((vendor) => (
            <Select.Option key={vendor} value={'v:' + vendor}>
              {vendor}
            </Select.Option>
          ))}
        </Select>
        {refresh}
      </div>
      <div className="mt-3 mb-5 flex flex-wrap items-center justify-between gap-2 border-b border-kumo-line">
        <div className="flex flex-wrap gap-x-4 @lg:gap-x-6">
          {kinds.map((kind) => {
            const selected = (filters.kind ?? 'all') === kind
            return (
              <button
                key={kind}
                type="button"
                aria-pressed={selected}
                className={`-mb-px cursor-pointer border-b-2 py-3 text-sm font-medium ${
                  selected
                    ? 'border-kumo-brand text-kumo-brand'
                    : 'border-transparent text-kumo-subtle hover:text-kumo-default'
                }`}
                onClick={() => change({ ...filters, kind: kind === 'all' ? undefined : kind })}
              >
                {t(kind)}
              </button>
            )
          })}
        </div>
        <span role="status" className="py-2 text-sm text-kumo-subtle">
          {models.length === 1 ? t('single') : t('count', { total: models.length })}
        </span>
      </div>
      <div className="grid gap-4 @2xl:grid-cols-2 @4xl:grid-cols-3">
        {models.slice(0, visible).map((model) => (
          <ModelCard key={model.id} model={model} currency={catalog.currency} />
        ))}
      </div>
      {!models.length && (
        <div className="rounded-xl border border-dashed border-kumo-line py-14 text-center text-sm text-kumo-subtle">
          <p>{t(catalog.models.length ? 'noMatch' : 'empty')}</p>
          {!!catalog.models.length && (
            <Link to={to} search={{}} className="mt-3 inline-block text-kumo-brand hover:underline">
              {t('reset')}
            </Link>
          )}
        </div>
      )}
      {visible < models.length && (
        <div className="mt-6 text-center">
          <WorkshopButton onClick={() => setVisible((n) => n + 24)}>{t('more')}</WorkshopButton>
        </div>
      )}
    </>
  )
}

export const ModelsPage = () => {
  const { t } = useTranslation('token')
  return (
    <CatalogLayout title={t('catalog')}>
      {(catalog, refresh) => <ModelList catalog={catalog} refresh={refresh} />}
    </CatalogLayout>
  )
}
