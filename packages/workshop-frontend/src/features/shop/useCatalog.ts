import { use, useMemo } from 'react'
import { useLoaderData } from '@tanstack/react-router'
import { getCurrentLocale, useTranslation } from '../../i18n'
import { loadTranslation, localize } from './catalog'

/** Preserve the active route, filters and source IDs when changing interface language. */
export const useCatalog = () => {
  useTranslation('shop')
  const locale = getCurrentLocale()
  const source = useLoaderData({ from: '/shop' })
  const copy = locale === 'zh-CN' ? null : use(loadTranslation(locale))
  const index = useMemo(() => locale === 'zh-CN' || !copy ? source : localize(source, locale, copy), [source, locale, copy])
  return { index, details: copy?.details }
}
