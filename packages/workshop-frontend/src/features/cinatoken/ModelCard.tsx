import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { ArrowRight, Check, Copy } from '@phosphor-icons/react'
import { useTranslation } from '../../i18n'
import { rate, type PublicModel } from './catalog'

export const ModelTitle = ({ model }: { model: PublicModel }) => (
  <div className="flex min-w-0 items-center gap-3">
    <div
      aria-hidden
      className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-kumo-tint text-lg font-semibold text-kumo-brand"
    >
      {Array.from(model.vendor)[0]?.toUpperCase()}
    </div>
    <div className="min-w-0">
      <h2 className="truncate font-semibold text-kumo-strong" title={model.name}>
        {model.name}
      </h2>
      <p className="mt-0.5 truncate text-xs text-kumo-subtle" title={model.id}>
        {model.vendor} · {model.id}
      </p>
    </div>
  </div>
)

export const CopyId = ({ id }: { id: string }) => {
  const { t } = useTranslation('token')
  const [result, setResult] = useState<'copy' | 'copied' | 'copyFailed'>('copy')
  return (
    <button
      type="button"
      className="inline-flex min-h-8 cursor-pointer items-center gap-1 text-kumo-subtle hover:text-kumo-default"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(id)
          setResult('copied')
        } catch {
          setResult('copyFailed')
        }
      }}
      onBlur={() => setResult('copy')}
    >
      {result === 'copied' ? <Check size={15} /> : <Copy size={15} />}
      <span aria-live="polite">{t(result)}</span>
    </button>
  )
}

export const ModelCard = ({ model, currency }: { model: PublicModel; currency: string }) => {
  const { t, i18n } = useTranslation('token')
  const tier = model.tiers[0]
  const fixed = model.mediaRates.find((item) => !item.variant && item.unit !== 'inputImage')
  const context =
    model.context && model.context % 1000 === 0
      ? model.context / 1000 + 'K'
      : model.context?.toLocaleString(i18n.language)
  return (
    <article className="flex min-w-0 flex-col rounded-2xl border border-kumo-line bg-kumo-base px-4 pt-4 pb-2">
      <ModelTitle model={model} />
      <div className="my-3 flex min-h-5 flex-wrap gap-1 text-xs text-kumo-subtle">
        {!!model.context && (
          <span className="rounded-md bg-kumo-tint px-2 py-0.5">
            {t('context')} {context}
          </span>
        )}
        {model.output.slice(0, 3).map((value) => (
          <span key={value} className="rounded-md bg-kumo-tint px-2 py-0.5 wrap-anywhere">
            {value === 'text' || value === 'image' || value === 'audio' || value === 'embedding'
              ? t(value)
              : value}
          </span>
        ))}
      </div>
      <div className="mt-auto">
        {tier && model.tiers.length === 1 && tier.upto === null ? (
          <dl className="grid grid-cols-2 divide-x divide-kumo-line">
            {(['input', 'output'] as const).map((side) => (
              <div className="min-w-0 last:pl-3" key={side}>
                <dt className="text-xs text-kumo-subtle">{t(side, { postProcess: [] })}</dt>
                <dd className="mt-1 text-sm font-semibold wrap-anywhere">
                  {rate(tier[side], currency, i18n.language)}
                  <span className="ml-1 text-[11px] font-normal text-kumo-subtle">{t('million')}</span>
                </dd>
              </div>
            ))}
          </dl>
        ) : fixed ? (
          <div className="min-h-10 text-sm">
            <div className="text-xs text-kumo-subtle">{t(fixed.unit)}</div>
            <span className="font-semibold">{rate(fixed.price, currency, i18n.language)}</span>
            {model.mediaRates.length > 1 && (
              <span className="ml-2 text-xs text-kumo-subtle">{t('variants')}</span>
            )}
          </div>
        ) : (
          <p className="flex min-h-10 items-center text-sm text-kumo-subtle">
            {t(tier ? 'tiered' : 'other')}
          </p>
        )}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-1 border-t border-kumo-line pt-1.5 text-xs">
          <CopyId id={model.id} />
          <Link
            to="/token/models/$vendor/$slug"
            params={{ vendor: model.vendor, slug: model.slug }}
            search={true}
            className="inline-flex min-h-8 items-center gap-1 font-medium text-kumo-brand hover:underline"
          >
            {t('details')} <ArrowRight size={14} />
          </Link>
        </div>
      </div>
    </article>
  )
}
