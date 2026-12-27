import { useCatalog } from '../../features/shop/useCatalog'
import { Link, useSearch } from '@tanstack/react-router'
import { ArrowRight, SortAscending } from '@phosphor-icons/react'
import { GuideGrid, ProjectGrid, SourceNote, StoreLink } from '../../features/shop/ShopCards'
import { searchShop, sectionPaths, type ShopItem, type ShopSection } from '../../features/shop/catalog'
import { productLink, shopProductsEnabled, type ShopSearch } from '../../features/shop/navigation'
import { useTranslation } from '../../i18n'
import { useDocumentTitle } from '../../useDocumentTitle'
import { ShopFilters } from './ShopFilters'

const pageSize = 12
const featured = {
  products: ['towels', 'coffee-makers', 'rattan-storage', 'eyewear'],
  services: ['architecture', 'vehicle-maintenance', 'ceramics', 'garden-consulting'],
}

const highlights = (items: ShopItem[], section: 'products' | 'services') => {
  const available = items.filter(item => item.kind === section && !item.referenceOnly)
  const selected = featured[section].flatMap(slug => available.filter(item => item.slug === slug))
  return [...new Set([...selected, ...available])].slice(0, 4)
}

export const ShopCatalogPage = ({ section }: { section: ShopSection }) => {
  const { t } = useTranslation('shop')
  const { index } = useCatalog()
  const { q, category, page, sort } = useSearch({ from: '/shop' })
  const search: ShopSearch = { q, category, page, sort }
  const filtered = Boolean(q || category || sort)
  const overview = section === 'all' && !filtered
  const title = section === 'all' ? t('title') : t(section)
  useDocumentTitle(title)

  const results = searchShop(index.items, section, search, index.language)
  const guides = results.filter(item => item.kind !== 'projects')
  const projects = results.filter(item => item.kind === 'projects')
  const total = filtered ? results.length : guides.length
  const pages = Math.max(1, Math.ceil(guides.length / pageSize))
  const current = Math.min(page ?? 1, pages)
  const visible = guides.slice((current - 1) * pageSize, current * pageSize)
  const to = sectionPaths[section]
  const detailSearch: ShopSearch = { ...search, origin: section === 'all' ? 'all' : undefined }
  const gridProps = { classes: index.ncl.classes, search: detailSearch }
  const projectList = projects.length > 0 && current === 1 && (
    <section className="space-y-4">
      <h2 className="text-lg font-semibold text-kumo-strong">{t('projects')}</h2>
      <ProjectGrid items={projects} search={detailSearch} />
    </section>
  )

  return (
    <div className="@container mx-auto w-full max-w-[1140px] px-4 py-7 wrap-anywhere text-kumo-default sm:px-8 md:py-10 lg:px-12">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight text-kumo-strong sm:text-[28px]">{title}</h1>
        {section === 'all' && shopProductsEnabled ? (
          <div className="flex flex-wrap items-center gap-2">
            <Link to={productLink.to} preload={false}
              className="inline-flex min-h-9 items-center gap-2 rounded-lg bg-kumo-contrast px-3 text-sm font-medium text-kumo-inverse hover:opacity-90">
              {t('merchandise')} <ArrowRight size={16} />
            </Link>
            <StoreLink />
          </div>
        ) : <StoreLink support={section === 'services'} />}
      </header>
      {section === 'all' && <p className="mt-2 text-sm leading-6 text-kumo-subtle">{t('summary')}</p>}
      <ShopFilters section={section} search={search} index={index} />

      <div className="mt-7 space-y-9">
        {overview ? (
          <>
            {(['products', 'services'] as const).map(kind => (
              <section key={kind} className="space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-lg font-semibold text-kumo-strong">{t(kind === 'products' ? 'products' : 'guides')}</h2>
                  <Link to={sectionPaths[kind]} className="inline-flex items-center gap-1 text-[13px] text-kumo-subtle hover:text-kumo-default hover:underline">
                    {t('viewAll', { total: guides.filter(item => item.kind === kind).length })} <ArrowRight size={14} />
                  </Link>
                </div>
                <GuideGrid {...gridProps} items={highlights(guides, kind)} />
              </section>
            ))}
            {projectList}
          </>
        ) : (
          <>
            {!filtered && projectList}
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 aria-live="polite" className="text-sm font-medium text-kumo-default">
                  {section === 'services' && !filtered ? t('guides') + ' · ' : ''}
                  {total === 1 ? t('resultOne') : t('results', { total })}
                </h2>
                <div className="flex flex-wrap items-center gap-4 text-[13px]">
                  {filtered && <Link to={to} search={{}} className="text-kumo-subtle underline underline-offset-4">{t('reset')}</Link>}
                  <Link to={to} search={{ q, category, sort: sort ? undefined : 'name' }}
                    className="inline-flex items-center gap-1 text-kumo-subtle hover:text-kumo-default">
                    <SortAscending size={16} /> {sort ? t('defaultSort') : t('nameSort')}
                  </Link>
                </div>
              </div>
              {results.length === 0 && <p role="status" className="py-16 text-center text-sm text-kumo-subtle">{t('empty')}</p>}
              {visible.length > 0 && <GuideGrid {...gridProps} items={visible} />}
            </section>
            {filtered && projectList}
            {pages > 1 && (
              <nav aria-label={title} className="flex flex-wrap items-center justify-center gap-3 text-sm sm:gap-5">
                <Link to={to} disabled={current === 1} search={{ q, category, sort, page: current > 2 ? current - 1 : undefined }}
                  className="rounded-lg border border-kumo-line px-3 py-2 hover:bg-kumo-tint aria-disabled:opacity-40">
                  {t('previous')}
                </Link>
                <span className="text-xs text-kumo-subtle">{t('page', { current, total: pages })}</span>
                <Link to={to} disabled={current === pages} search={{ q, category, sort, page: current + 1 }}
                  className="rounded-lg border border-kumo-line px-3 py-2 hover:bg-kumo-tint aria-disabled:opacity-40">
                  {t('next')}
                </Link>
              </nav>
            )}
          </>
        )}
      </div>
      <SourceNote ncl={index.ncl} />
    </div>
  )
}
