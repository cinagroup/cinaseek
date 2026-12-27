import { ArrowLeft, Check } from '@phosphor-icons/react'
import { useCatalog } from '../../features/shop/useCatalog'
import { Link, useSearch } from '@tanstack/react-router'
import { GuideGrid, GuideImage, SourceNote, StoreLink } from '../../features/shop/ShopCards'
import { ShopMissing } from '../../features/shop/ShopStatus'
import { sectionPaths, type GuideDetail, type ProjectDetail, type ShopKind } from '../../features/shop/catalog'
import { useTranslation } from '../../i18n'
import { useDocumentTitle } from '../../useDocumentTitle'

type DetailProps = {
  kind: ShopKind
  slug: string
  details: Record<string, GuideDetail | ProjectDetail>
}

const Checklist = ({ title, lines }: { title: string; lines: string[] }) => (
  <section className="mt-7">
    <h2 className="text-base font-semibold text-kumo-strong">{title}</h2>
    <ul className="mt-3 space-y-2 text-sm leading-6">
      {lines.map(line => (
        <li key={line} className="flex items-start gap-2">
          <Check className="mt-1 shrink-0 text-kumo-subtle" size={16} /> {line}
        </li>
      ))}
    </ul>
  </section>
)

const ProjectScope = ({ detail }: { detail: ProjectDetail }) => {
  const { t } = useTranslation('shop')
  return (
    <>
      <Checklist title={t('deliverables')} lines={detail.deliverables} />
      <dl className="mt-7 divide-y divide-kumo-line border-y border-kumo-line text-sm leading-6">
        {(['timing', 'prepare', 'quote', 'exclusions'] as const).map(key => (
          <div key={key} className="grid gap-1 py-3 @sm:grid-cols-[8rem_1fr] @sm:gap-3">
            <dt className="text-kumo-subtle">{t(key)}</dt>
            <dd>{key === 'timing' ? detail.typicalWindow : detail[key]}</dd>
          </div>
        ))}
      </dl>
    </>
  )
}

export const ShopDetailPage = ({ kind, slug, details }: DetailProps) => {
  const { t } = useTranslation('shop')
  const { index: { items, ncl }, details: translated } = useCatalog()
  const search = useSearch({ from: '/shop' })
  const { origin, ...filters } = search
  const section = origin === 'all' ? 'all' : kind === 'products' ? 'products' : 'services'
  const item = items.find(row => row.kind === kind && row.slug === slug)
  const detail = (translated ?? details)[`${kind}/${slug}`]
  useDocumentTitle(item?.name ?? t('missing'))
  if (!item || !detail) return <ShopMissing />

  const related = items.filter(row => row.kind === kind && row.category === item.category &&
    row.slug !== slug && !row.referenceOnly).slice(0, 4)

  return (
    <article className="@container mx-auto w-full max-w-[1080px] px-5 py-7 wrap-anywhere text-kumo-default sm:px-8 md:py-10 lg:px-12">
      <Link to={sectionPaths[section]} search={filters} className="inline-flex items-center gap-2 text-sm text-kumo-subtle hover:text-kumo-default">
        <ArrowLeft size={16} /> {origin === 'all' ? t('backHome') : t('back', { section: t(section) })}
      </Link>
      <div className={kind === 'projects' ? 'mt-8 max-w-2xl' : 'mt-7 grid items-start gap-7 @2xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] @2xl:gap-10'}>
        {kind !== 'projects' && (
          <figure className="mx-auto w-full max-w-[340px]">
            <GuideImage key={slug} item={item} large />
            <figcaption className="mt-2 text-center text-xs text-kumo-subtle">{t('illustration')}</figcaption>
          </figure>
        )}
        <div>
          <div className="flex flex-wrap gap-2 text-[13px] text-kumo-subtle">
            <span>{t(kind === 'services' ? 'guides' : kind)}</span>
            <span>· {ncl.classes[item.category]}</span>
            {item.basicNumbers.length > 0 && <span>· {item.basicNumbers.join(' · ')}</span>}
            {item.referenceOnly && <strong>· {t('reference')}</strong>}
          </div>
          <h1 className="mt-3 text-2xl font-semibold tracking-tight text-kumo-strong sm:text-3xl">{item.name}</h1>
          <p className="mt-3 text-[15px] leading-7 text-kumo-subtle">{item.usage}</p>
          {'deliverables' in detail ? <ProjectScope detail={detail} /> : (
            <>
              <Checklist title={t(item.referenceOnly ? 'notes' : kind === 'products' ? 'selection' : 'requirements')}
                lines={detail.selection} />
              {detail.specFields.length > 0 && (
                <Checklist title={t(kind === 'products' ? 'specs' : 'prepareService')} lines={detail.specFields} />
              )}
            </>
          )}
          {kind !== 'products' && !item.referenceOnly && <div className="mt-7"><StoreLink support /></div>}
        </div>
      </div>
      {kind !== 'projects' && related.length > 0 && (
        <section className="mt-12 space-y-4 border-t border-kumo-line pt-7">
          <h2 className="text-lg font-semibold text-kumo-strong">{t('related')}</h2>
          <GuideGrid items={related} classes={ncl.classes} search={search} />
        </section>
      )}
      <SourceNote ncl={ncl} />
    </article>
  )
}
