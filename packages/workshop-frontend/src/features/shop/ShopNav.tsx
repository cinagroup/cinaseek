import { useId, useRef, useState } from 'react'
import { useRouterState } from '@tanstack/react-router'
import { BookOpen, CaretDown, Handshake, Package, Storefront, ShoppingCart, Receipt, ArrowsCounterClockwise, UserCircle } from '@phosphor-icons/react'
import SidebarItem from '../../components/AppShell/SidebarItem'
import { useTranslation } from '../../i18n'
import { buyerLinks, shopBuyerEnabled, isPublicShopPath, productLink, shopLinks, shopProductsEnabled } from './navigation'

export const ShopNav = ({ collapsed }: { collapsed: boolean }) => {
  const { t } = useTranslation('shell')
  const pathname = useRouterState({ select: s => s.location.pathname })
  const [choice, setChoice] = useState<{ path: string; open: boolean }>()
  const open = choice?.path === pathname ? choice.open :
    isPublicShopPath(pathname) || (shopBuyerEnabled && pathname.startsWith('/shop/')) || (shopProductsEnabled && /^\/shop\/products(?:\/|$)/.test(pathname))
  const toggle = useRef<HTMLButtonElement>(null)
  const id = useId()
  const [home, guides, services] = shopLinks
  return (
    <div onKeyDown={event => {
      if (event.key !== 'Escape' || !open || collapsed) return
      event.stopPropagation()
      setChoice({ path: pathname, open: false })
      toggle.current?.focus()
    }}>
      <div className="flex items-center gap-0.5">
        <div className="min-w-0 flex-1">
          <SidebarItem to={home.to} label={t(home.label)} collapsed={collapsed}
            icon={<Storefront size={15} />} matchPrefix={collapsed || !open} />
        </div>
        {!collapsed && (
          <button ref={toggle} type="button" aria-expanded={open} aria-controls={id}
            aria-label={t('nav.shopMenu')} onClick={() => setChoice({ path: pathname, open: !open })}
            className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg text-kumo-subtle hover:bg-kumo-tint hover:text-kumo-default md:size-8">
            <CaretDown size={14} className={open ? '' : '-rotate-90'} />
          </button>
        )}
      </div>
      {!collapsed && (
        <div id={id} hidden={!open} className="mt-0.5 ml-5 space-y-0.5 border-l border-kumo-line pl-1.5">
          {shopProductsEnabled && (
            <SidebarItem to={productLink.to} label={t(productLink.label)} icon={<Package size={14} />}
              matchPrefix requiresAuth />
          )}
          {shopBuyerEnabled && buyerLinks.map(({ to, label }, i) => {
            const Icon = [ShoppingCart, Receipt, ArrowsCounterClockwise, UserCircle][i]
            return <SidebarItem key={to} to={to} label={t(label)} icon={<Icon size={14} />} matchPrefix requiresAuth />
          })}
          <SidebarItem to={guides.to} label={t(guides.label)} icon={<BookOpen size={14} />} matchPrefix />
          <SidebarItem to={services.to} label={t(services.label)} icon={<Handshake size={14} />} matchPrefix />
        </div>
      )}
    </div>
  )
}
