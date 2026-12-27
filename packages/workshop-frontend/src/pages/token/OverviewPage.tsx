import { Link } from '@tanstack/react-router'
import { ArrowRight, ArrowSquareOut, Buildings, Cube, Key, Receipt, UserCircle } from '@phosphor-icons/react'
import { CatalogLayout } from '../../features/cinatoken/CatalogLayout'
import { tokenAccountEnabled, tokenSite } from '../../features/cinatoken/navigation'
import { useTranslation } from '../../i18n'

export const OverviewPage = () => {
  const { t } = useTranslation('token')
  return (
    <CatalogLayout title={t('overview')} note={t('overviewNote')}>
      {({ models }, refresh) => (
        <>
          <div className="grid gap-4 @lg:grid-cols-2">
            {(
              [
                ['/token/models', 'catalog', Cube, models.length],
                ['/token/providers', 'providers', Buildings, new Set(models.map((m) => m.vendor)).size],
              ] as const
            ).map(([to, label, Icon, count]) => (
              <Link
                to={to}
                key={to}
                className="group rounded-2xl border border-kumo-line p-6 hover:bg-kumo-tint"
              >
                <div className="flex items-center gap-2 text-sm font-medium">
                  <Icon size={19} />
                  {t(label)}
                </div>
                <div className="mt-5 flex items-center justify-between gap-3">
                  <span className="text-3xl font-semibold tabular-nums">{count}</span>
                  <ArrowRight size={20} className="text-kumo-brand" />
                </div>
              </Link>
            ))}
          </div>
          <div className="my-6 flex items-center justify-between gap-4 text-sm">
            {!models.length ? (
              <p className="text-kumo-subtle">{t('empty')}</p>
            ) : (
              <Link to="/token/models" className="text-kumo-brand hover:underline">
                {t('browse')}
              </Link>
            )}
            {refresh}
          </div>
          {tokenAccountEnabled && (
            <>
              <Link
                to="/token/account"
                className="flex items-center gap-3 border-t border-kumo-line py-4 text-sm hover:text-kumo-brand"
              >
                <UserCircle size={18} />
                {t('accountTitle')}
                <ArrowRight className="ml-auto" size={16} />
              </Link>
              <Link
                to="/token/usage"
                className="flex items-center gap-3 border-t border-kumo-line py-4 text-sm hover:text-kumo-brand"
              >
                <Receipt size={18} />
                {t('usage')}
                <ArrowRight className="ml-auto" size={16} />
              </Link>
            </>
          )}
          {(
            [
              ['/account', 'account', UserCircle],
              ['/account/keys', 'keys', Key],
              ['/account/activity', 'usage', Receipt],
            ] as const
          )
            .filter(([path]) => !tokenAccountEnabled || path === '/account/keys')
            .map(([path, label, Icon]) => (
              <a
                key={path}
                href={tokenSite + path}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-3 border-t border-kumo-line py-4 text-sm hover:text-kumo-brand"
              >
                <Icon size={18} />
                {t(label)}
                <ArrowSquareOut className="ml-auto" size={16} />
              </a>
            ))}
        </>
      )}
    </CatalogLayout>
  )
}
