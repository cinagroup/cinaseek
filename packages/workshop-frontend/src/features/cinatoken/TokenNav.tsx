import { useId, useRef, useState } from 'react'
import { useRouterState } from '@tanstack/react-router'
import { CaretDown, Cpu, Cube, Receipt, SquaresFour, Wallet } from '@phosphor-icons/react'
import SidebarItem from '../../components/AppShell/SidebarItem'
import { useTranslation } from '../../i18n'
import { isPublicTokenPath, tokenLinks } from './navigation'

export const TokenNav = ({ collapsed }: { collapsed: boolean }) => {
  const { t } = useTranslation('shell')
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const [menu, setMenu] = useState<{ path: string; open: boolean }>()
  const open = menu?.path === pathname ? menu.open : /^\/token(?:\/|$)/.test(pathname)
  const toggle = useRef<HTMLButtonElement>(null)
  const id = useId()
  return (
    <div
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !open || collapsed) return
        event.stopPropagation()
        setMenu({ path: pathname, open: false })
        toggle.current?.focus()
      }}
    >
      <div className="flex items-center gap-0.5">
        <div className="min-w-0 flex-1">
          <SidebarItem
            to="/token"
            label={t('nav.token')}
            collapsed={collapsed}
            icon={<Cpu size={15} />}
            matchPrefix={collapsed || !open}
          />
        </div>
        {!collapsed && (
          <button
            ref={toggle}
            type="button"
            aria-expanded={open}
            aria-controls={id}
            aria-label={t('nav.tokenMenu')}
            onClick={() => setMenu({ path: pathname, open: !open })}
            className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg text-kumo-subtle hover:bg-kumo-tint md:size-8"
          >
            <CaretDown size={14} className={open ? '' : '-rotate-90'} />
          </button>
        )}
      </div>
      {!collapsed && (
        <div hidden={!open} id={id} className="mt-0.5 ml-5 space-y-0.5 border-l border-kumo-line pl-1.5">
          <SidebarItem to="/token" label={t('nav.tokenOverview')} icon={<SquaresFour size={14} />} />
          {tokenLinks.slice(1).map(({ to, label }) => {
            const Icon = to === '/token/account' ? Wallet : to === '/token/usage' ? Receipt : Cube
            return (
              <SidebarItem
                key={to}
                to={to}
                label={t(label)}
                icon={<Icon size={14} />}
                matchPrefix
                requiresAuth={!isPublicTokenPath(to)}
              />
            )
          })}
        </div>
      )}
    </div>
  )
}
