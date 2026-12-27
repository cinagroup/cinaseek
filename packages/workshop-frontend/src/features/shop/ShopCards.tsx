import { useState, type ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import { ArrowRight, ArrowSquareOut, BookOpen, Briefcase } from '@phosphor-icons/react'
import { useTranslation } from '../../i18n'
import { imageFor, type ShopIndex, type ShopItem } from './catalog'
import type { ShopSearch } from './navigation'

export const selectStyle = '!h-auto min-h-9 !w-full min-w-0 py-1.5 text-left text-sm [&>span]:!whitespace-normal [&>span]:wrap-anywhere'
export const optionStyle = 'max-w-[min(24rem,calc(100vw-3rem))] wrap-anywhere'

export const StoreLink = ({ support = false, productId }: { support?: boolean; productId?: number }) => {
  const { t } = useTranslation('shop')
  const direct = productId && import.meta.env.VITE_SHOP_STORE_LINKS === 'true'
  const path = support ? 'service' : direct ? `goods/${productId}` : 'goods'
  return (
    <a href={`https://shop.cinaseek.si/${path}`}
      target="_blank" rel="noopener noreferrer" className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg
      border border-kumo-line bg-kumo-base px-3 text-[13px] font-medium text-kumo-default hover:bg-kumo-tint">
      {t(support ? 'contact' : direct ? 'storeProduct' : 'store')} <ArrowSquareOut size={15} />
    </a>
  )
}

export const GuideImage = ({ item, large = false }: { item: ShopItem; large?: boolean }) => {
  const [failed, setFailed] = useState(false)
  return (
    <div className="flex aspect-square w-full items-center justify-center overflow-hidden rounded-xl bg-kumo-elevated ring-1 ring-kumo-line ring-inset">
      {failed ? <BookOpen size={32} className="text-kumo-subtle" /> : (
        <img src={imageFor(item)} alt="" width={313} height={313}
          loading={large ? 'eager' : 'lazy'} decoding="async" onError={() => setFailed(true)}
          className="size-full object-cover motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-[1.035]" />
      )}
    </div>
  )
}

const ItemLink = ({ item, search, children }: { item: ShopItem; search: ShopSearch; children: ReactNode }) => {
  const props = {
    className: 'group block min-w-0 rounded-xl text-left wrap-anywhere focus-visible:outline-kumo-ring',
    search, children,
  }
  if (item.kind === 'projects') {
    return <Link {...props} to="/shop/services/projects/$id" params={{ id: item.slug }} />
  }
  const to = item.kind === 'products' ? '/shop/guides/$slug' : '/shop/services/guides/$slug'
  return <Link {...props} to={to} params={{ slug: item.slug }} />
}

type GridProps = {
  items: ShopItem[]
  search: ShopSearch
  classes: ShopIndex['ncl']['classes']
}

export const GuideGrid = ({ items, classes, search }: GridProps) => {
  const { t } = useTranslation('shop')
  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-7 sm:gap-x-5 @3xl:grid-cols-4">
      {items.map(item => (
        <ItemLink key={item.kind + item.slug} item={item} search={search}>
          <GuideImage item={item} />
          <div className="mt-3 flex items-start justify-between gap-1 text-[15px] font-medium text-kumo-strong group-hover:underline">
            {item.name}
            <ArrowRight size={14} className="mt-1 shrink-0 text-kumo-subtle transition-transform group-hover:translate-x-0.5" />
          </div>
          <p className="mt-1 text-xs leading-5 text-kumo-subtle">
            <span>{classes[item.category]}</span>
            {item.basicNumbers.length > 0 && <span className="tabular-nums"> · {item.basicNumbers.join(' · ')}</span>}
            {item.referenceOnly && <span> · {t('reference')}</span>}
          </p>
        </ItemLink>
      ))}
    </div>
  )
}

export const ProjectGrid = ({ items, search }: Omit<GridProps, 'classes'>) => (
  <div className="grid gap-3 @2xl:grid-cols-3">
    {items.map(item => (
      <ItemLink key={item.slug} item={item} search={search}>
        <div className="h-full rounded-xl border border-kumo-line p-5 transition-colors group-hover:bg-kumo-tint">
          <h3 className="flex items-center gap-2 text-[15px] font-medium text-kumo-strong">
            <Briefcase size={18} className="text-kumo-subtle" />
            {item.name}
            <ArrowRight size={16} className="ml-auto text-kumo-subtle" />
          </h3>
          <p className="mt-2 text-[13px] leading-5 text-kumo-subtle">{item.usage}</p>
        </div>
      </ItemLink>
    ))}
  </div>
)

export const SourceNote = ({ ncl }: Pick<ShopIndex, 'ncl'>) => {
  const { t } = useTranslation('shop')
  return (
    <footer className="mt-12 flex flex-wrap justify-between gap-x-5 gap-y-2 border-t border-kumo-line py-6 text-xs leading-5 text-kumo-subtle">
      <span>{t('source')}</span>
      <a className="hover:underline" href={ncl.source} target="_blank" rel="noopener noreferrer">
        {t('edition', { version: ncl.version, date: ncl.effectiveDate })} · {ncl.copyright}
      </a>
    </footer>
  )
}
