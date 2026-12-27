import { useEffect, useState } from 'react'
import { Link } from '@tanstack/react-router'
import type { BuyerResult } from '@gadgets/workshop-shared/shop-buyer'
import { WorkshopButton as Button } from '../../components/WorkshopControls'
import { BuyerBoundary, ConnectPrompt, ReadBuyer, Store, linkStyle, panel, useBuyer } from '../../features/shop/BuyerSession'
import { buyerLinks } from '../../features/shop/navigation'
import { useTranslation } from '../../i18n'
import { useTheme } from '../../ThemeContext'
import { useDocumentTitle } from '../../useDocumentTitle'
import { Cart, Checkout } from './Cart'
import { OrderDetail, OrderList, RefundDetail, RefundList } from './Orders'

type Page = { view: 'account' | 'cart' | 'checkout' | 'orders' | 'detail' | 'refunds' | 'refund'; reference?: string }

const Account = () => {
  const { account, run, busy, request, refresh } = useBuyer()
  const { t, i18n } = useTranslation('buyer')
  const { themeMode } = useTheme()
  const [pair, setPair] = useState<BuyerResult<'connect'>>()
  const [confirm, setConfirm] = useState(false)
  const { link, features } = account
  const pending = pair ? { ...pair, state: 'pending', hint: '' } : account.request
  const expires = pending?.expires
  useEffect(() => {
    if (!expires) return
    const timer = window.setTimeout(refresh, Math.min(300_000, Math.max(1000, expires * 1000 - Date.now() + 1000)))
    return () => window.clearTimeout(timer)
  }, [expires, refresh])
  const approved = pending?.state === 'accepted'
  const rejected = pending?.state === 'declined'
  const storePath = 'user/seek-link?' + new URLSearchParams({ lang: i18n.language, theme: themeMode })
  return <section className={panel}>
    <p className="font-medium text-kumo-strong">{account.store}</p>
    <p className="max-w-2xl text-kumo-subtle">{t('scope')}</p>
    {link ? <>
      <p role="status" className="text-lg font-medium">{link.valid ? <>{t('linked')} · <bdi>{link.hint}</bdi></> : t('invalid')}</p>
      <div className="flex flex-wrap items-center gap-3">
        {confirm ? <>
          <span>{t('confirmDisconnect')}</span>
          <Button tone="danger" disabled={busy} onClick={() => run(async () => { await request('disconnect'); refresh() })}>
            {t('disconnect')}
          </Button>
          <Button disabled={busy} onClick={() => setConfirm(false)}>{t('cancel')}</Button>
        </> : <Button onClick={() => setConfirm(true)}>{t('disconnect')}</Button>}
      </div>
    </> : pending && !rejected ? <>
      {approved ? <strong className="text-lg"><bdi>{pending.hint || t('invalid')}</bdi></strong> : <>
        {pair && <div className="rounded-lg bg-kumo-tint px-2 py-5 text-center font-mono text-lg font-semibold tracking-wider sm:text-3xl sm:tracking-widest"
          role="status">{pair.code}</div>}
        <p>{t(pair ? 'how' : 'lost')}</p>
        <Store path={storePath}>{t('openPair')}</Store>
      </>}
      <p className="text-xs text-kumo-subtle">{t('until', { time: new Date(pending.expires * 1000).toLocaleTimeString(i18n.language) })}</p>
      <div className="flex flex-wrap gap-3">
        {approved && pending.hint && <Button tone="primary" disabled={busy} onClick={() => run(async () => {
          await request('confirmLink', { id: pending.id })
          refresh()
        })}>{t('confirmLink')}</Button>}
        <Button disabled={busy} onClick={refresh}>{t('refresh')}</Button>
        <Button disabled={busy} onClick={() => run(async () => {
          await request('cancelLink', { id: pending.id })
          refresh()
        })}>{t('cancel')}</Button>
      </div>
    </> : features.connect ? <>
      {rejected && <p role="status">{t('declined')}</p>}
      <Button tone="primary" disabled={busy} onClick={() => run(async () => setPair(await request('connect')))}>{t('pair')}</Button>
    </> : <p>{t('disabled')}</p>}
  </section>
}

const Content = ({ view, reference }: Page) => {
  const { account } = useBuyer()
  const { t } = useTranslation('buyer')
  const flags = account.features
  if (view === 'account') return <Account />
  if (!account.link?.valid) return <ConnectPrompt />
  if (view === 'cart' && flags.cart) return <ReadBuyer action="cart">{data => <Cart data={data} />}</ReadBuyer>
  if (view === 'checkout' && flags.checkout) return <Checkout />
  if (view === 'orders' && flags.orders) return <OrderList />
  if (view === 'detail' && flags.orders && reference && /^[A-Za-z0-9_-]{1,64}$/.test(reference)) {
    return <ReadBuyer action="detail" values={{ ref: reference }}>{data => <OrderDetail data={data} />}</ReadBuyer>
  }
  if (view === 'refunds' && flags.refunds) return <RefundList />
  if (view === 'refund' && flags.refunds && reference && /^[1-9]\d{0,9}$/.test(reference)) {
    return <ReadBuyer action="refund" values={{ id: Number(reference) }}>{data => <RefundDetail data={data} />}</ReadBuyer>
  }
  return <p role="status">{t('disabled')}</p>
}

const storePaths = { account: 'user', cart: 'cart', checkout: 'cart', orders: 'order', detail: 'order',
  refunds: 'user/refunds', refund: 'user/refunds' }

export const BuyerPage = ({ view, reference }: Page) => {
  const { t } = useTranslation(['buyer', 'shell'])
  useDocumentTitle(t(view))
  const active = view === 'checkout' ? 'cart' : view === 'detail' ? 'orders' : view === 'refund' ? 'refunds' : view
  const path = (view === 'detail' || view === 'refund') && reference && /^[A-Za-z0-9_-]{1,64}$/.test(reference)
    ? storePaths[view] + '/' + reference : storePaths[view]
  return <article className="@container mx-auto w-full max-w-[990px] space-y-6 px-4 py-7 text-sm leading-6 wrap-anywhere text-kumo-default sm:px-8 lg:px-12 [&_button]:!h-auto [&_button]:min-h-9 [&_button]:max-w-full [&_button]:!whitespace-normal [&_button]:py-1.5">
    <nav aria-label={t('accountNav')} className="flex flex-wrap gap-x-4 gap-y-2 text-[13px] text-kumo-subtle">
      <Link to="/shop/products" className="py-1 hover:text-kumo-strong">{t('merchandise')}</Link>
      {buyerLinks.map(({ to, label }) => <Link key={to} to={to} aria-current={to.endsWith('/' + active) ? 'page' : undefined}
        className="border-b-2 border-transparent py-1 hover:text-kumo-strong aria-[current=page]:border-kumo-contrast aria-[current=page]:text-kumo-strong">
        {t(label, { ns: 'shell' })}
      </Link>)}
    </nav>
    <h1 className="text-2xl font-semibold tracking-tight text-kumo-strong">{t(view)}</h1>
    <BuyerBoundary key={view + reference}>
      <Content view={view} reference={reference} />
      <footer className="flex flex-wrap gap-5 border-t border-kumo-line pt-4 text-[13px] text-kumo-subtle">
        <Store path={path} /><Store path="service">{t('contact')}</Store>
        <Link className={linkStyle} to="/shop/products">{t('continue')}</Link>
      </footer>
    </BuyerBoundary>
  </article>
}
