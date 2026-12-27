import { Link } from '@tanstack/react-router'
import { ArrowRight } from '@phosphor-icons/react'
import { CatalogLayout } from '../../features/cinatoken/CatalogLayout'
import { useTranslation } from '../../i18n'

export const ProvidersPage = () => {
  const { t } = useTranslation('token')
  return (
    <CatalogLayout title={t('providers')}>
      {({ models }, refresh) => {
        const counts = new Map<string, number>()
        for (const model of models) counts.set(model.vendor, (counts.get(model.vendor) ?? 0) + 1)
        return (
          <>
            <div className="mb-5 flex items-center justify-between gap-2 text-sm">
              <Link to="/token/models" className="text-kumo-brand hover:underline">
                {t('browse')}
              </Link>
              {refresh}
            </div>
            {!counts.size && (
              <p role="status" className="text-sm text-kumo-subtle">
                {t('empty')}
              </p>
            )}
            <div className="grid gap-3 @xl:grid-cols-2 @4xl:grid-cols-3">
              {[...counts]
                .toSorted(([a], [b]) => a.localeCompare(b))
                .map(([vendor, total]) => (
                  <Link
                    key={vendor}
                    to="/token/models"
                    search={{ vendor }}
                    className="flex items-center justify-between gap-3 rounded-xl border border-kumo-line p-5 hover:bg-kumo-tint"
                  >
                    <div className="min-w-0">
                      <h2 className="font-semibold wrap-anywhere">{vendor}</h2>
                      <p className="mt-1 text-sm text-kumo-subtle">
                        {total === 1 ? t('single') : t('count', { total })}
                      </p>
                    </div>
                    <ArrowRight size={16} />
                  </Link>
                ))}
            </div>
          </>
        )
      }}
    </CatalogLayout>
  )
}
