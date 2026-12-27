import { Link, useParams } from '@tanstack/react-router'
import { ArrowLeft, ArrowSquareOut } from '@phosphor-icons/react'
import { useTranslation } from '../../i18n'
import { CatalogLayout } from '../../features/cinatoken/CatalogLayout'
import { CopyId, ModelTitle } from '../../features/cinatoken/ModelCard'
import { rate } from '../../features/cinatoken/catalog'
import { tokenSite } from '../../features/cinatoken/navigation'

export const ModelDetailPage = () => {
  const { t, i18n } = useTranslation('token')
  const { vendor, slug } = useParams({ from: '/token/models/$vendor/$slug' })
  return (
    <CatalogLayout title={t('details')}>
      {({ models, currency }, refresh) => {
        const model = models.find((m) => m.vendor === vendor && m.slug === slug)
        const back = (
          <div className="mb-5 flex items-center justify-between">
            <Link
              to="/token/models"
              search={true}
              className="inline-flex items-center gap-1 text-sm text-kumo-brand hover:underline"
            >
              <ArrowLeft size={16} /> {t('catalog')}
            </Link>
            {refresh}
          </div>
        )
        if (!model)
          return (
            <>
              {back}
              <p role="status">{t('notFound')}</p>
            </>
          )
        const values = {
          context: model.context?.toLocaleString(i18n.language),
          max: model.maxTokens?.toLocaleString(i18n.language),
          inputs: model.input.join(', '),
          outputs: model.output.join(', '),
          protocols: model.protocols.join(', '),
          groups: model.groups.join(', '),
        }
        return (
          <>
            {back}
            <ModelTitle model={model} />
            <div className="my-3 flex flex-wrap items-center gap-2 text-sm">
              <code className="select-all wrap-anywhere">{model.id}</code>
              <CopyId id={model.id} />
            </div>
            {model.description && (
              <p className="my-5 max-w-prose text-sm leading-6 whitespace-pre-wrap text-kumo-subtle wrap-anywhere">
                {model.description}
              </p>
            )}
            <dl className="grid gap-5 rounded-xl border border-kumo-line p-5 text-sm @md:grid-cols-2 @3xl:grid-cols-3">
              {(Object.keys(values) as (keyof typeof values)[]).map((key) => (
                <div key={key}>
                  <dt className="text-kumo-subtle">{t(key, { postProcess: [] })}</dt>
                  <dd className="mt-1 font-medium wrap-anywhere">{values[key] || '—'}</dd>
                </div>
              ))}
            </dl>
            <h2 className="mt-7 mb-3 font-semibold">
              {t(model.mediaRates.length ? 'mediaRates' : 'rates')} · {currency}
            </h2>
            {model.mediaRates.map((item, index) => (
              <div
                key={index}
                className="flex flex-wrap justify-between gap-3 border-b border-kumo-line py-3 text-sm"
              >
                <span className="wrap-anywhere">
                  {t(item.unit)} {item.variant ?? ''}
                </span>
                <span>
                  {rate(item.price, currency, i18n.language)}{' '}
                  {item.minimum ? t('minimum', { value: item.minimum }) : ''}
                </span>
              </div>
            ))}
            {model.tiers.length
              ? model.tiers.map((tier, index) => (
                  <div
                    key={index}
                    className="flex flex-wrap justify-between gap-3 border-b border-kumo-line py-3 text-sm"
                  >
                    <span>{tier.upto === null ? t('above') : t('upto', { limit: tier.upto })}</span>
                    {(['input', 'output'] as const).map((key) => (
                      <span key={key}>
                        {t(key, { postProcess: [] })} {rate(tier[key], currency, i18n.language)}{' '}
                        {t('million')}
                      </span>
                    ))}
                  </div>
                ))
              : !model.mediaRates.length && <p className="text-sm text-kumo-subtle">{t('other')}</p>}
            <a
              className="mt-6 inline-flex items-center gap-1 text-sm text-kumo-brand hover:underline"
              target="_blank"
              rel="noopener noreferrer"
              href={`${tokenSite}/models/${encodeURIComponent(vendor)}/${encodeURIComponent(slug)}`}
            >
              {t('open')} <ArrowSquareOut size={15} />
            </a>
          </>
        )
      }}
    </CatalogLayout>
  )
}
