import type { ReactNode } from 'react'
import { ArrowsClockwise, ArrowSquareOut } from '@phosphor-icons/react'
import { WorkshopButton } from '../../components/WorkshopControls'
import { useDocumentTitle } from '../../useDocumentTitle'
import { useTranslation } from '../../i18n'
import { tokenSite } from './navigation'
import { useCatalog } from './useCatalog'
import type { Catalog } from './catalog'

export const CatalogLayout = ({
  title,
  note,
  children,
}: {
  title: string
  note?: string
  children: (catalog: Catalog, refresh: ReactNode) => ReactNode
}) => {
  const { t, i18n } = useTranslation('token')
  const { catalog, status, refresh } = useCatalog()
  useDocumentTitle(title)
  const button = (
    <WorkshopButton
      aria-label={t('refresh')}
      title={t('refresh')}
      className="!h-9 !px-2.5"
      disabled={status === 'loading'}
      onClick={refresh}
    >
      <ArrowsClockwise size={17} className={status === 'loading' ? 'motion-safe:animate-spin' : ''} />
    </WorkshopButton>
  )
  return (
    <div className="@container mx-auto w-full max-w-[1200px] px-4 py-7 text-kumo-default sm:px-8 md:py-9 lg:px-10">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight text-kumo-strong sm:text-[28px]">{title}</h1>
        <a
          href={tokenSite}
          rel="noopener noreferrer"
          target="_blank"
          className="inline-flex items-center gap-1 text-sm font-medium text-kumo-brand hover:underline"
        >
          CinaToken <ArrowSquareOut size={15} />
        </a>
      </header>
      <p className="mt-2 mb-5 text-sm leading-6 text-kumo-subtle">{note ?? t('note')}</p>
      {status === 'error' && (
        <div role="alert" className="mb-4 flex items-center gap-3 text-sm text-kumo-danger">
          {t(catalog ? 'stale' : 'unavailable')}
          {!catalog && button}
        </div>
      )}
      {!catalog && status === 'loading' && <p role="status">{t('loading')}</p>}
      {catalog && (
        <>
          {children(catalog, button)}
          <p className="mt-5 text-xs text-kumo-subtle">
            {t('updated', { time: new Date(catalog.generatedAt).toLocaleString(i18n.language) })}
          </p>
        </>
      )}
    </div>
  )
}
