import { useState } from 'react'
import { Link, useNavigate, useRouterState } from '@tanstack/react-router'
import { Select } from '@cloudflare/kumo'
import { Minus, Plus, Trash } from '@phosphor-icons/react'
import type { BuyerResult } from '@gadgets/workshop-shared/shop-buyer'
import { WorkshopButton as Button } from '../../components/WorkshopControls'
import { useTranslation } from '../../i18n'
import { optionStyle, selectStyle } from '../../features/shop/ShopCards'
import { ReadBuyer, Store, linkStyle, panel, primary, useBuyer, useExpired } from '../../features/shop/BuyerSession'

declare module '@tanstack/react-router' {
  interface HistoryState {
    shopSelection?: number[]
  }
}

type CartData = BuyerResult<'cart'>
type Line = CartData['items'][number]
const cents = (price: string) => Number(price.replace('.', ''))

export const AddProduct = ({ productId, sku, available }: { productId: number; sku?: string; available: boolean }) => {
  const { account, run, busy, request } = useBuyer()
  const { t } = useTranslation('buyer')
  const [added, setAdded] = useState(false)
  const navigate = useNavigate()
  if (!account.link?.valid) return <Link className={primary} to="/shop/account">{t('link')}</Link>
  if (!account.features.cart) return <p>{t('disabled')}</p>
  const add = (buy: boolean) => run(async () => {
    const { id } = await request('add', { productId, quantity: 1, sku, buyNow: buy })
    if (buy) await navigate({ to: '/shop/checkout', state: { shopSelection: [id] } })
    else setAdded(true)
  })
  return <div className="space-y-3 text-sm">
    <div className="flex flex-wrap items-center gap-3">
      <Button disabled={busy || !available || !sku} tone="primary" onClick={() => add(false)}>{t('add')}</Button>
      {account.features.checkout && <Button disabled={busy || !available || !sku} onClick={() => add(true)}>{t('buy')}</Button>}
      <Link className={linkStyle} to="/shop/cart">{t('cart')}</Link>
    </div>
    <p role="status" className="text-kumo-subtle">{!sku ? t('pick') : !available ? t('unavailable') : added ? t('added') : t('priceNote')}</p>
  </div>
}

const ItemName = ({ item }: { item: Line }) => {
  const { t } = useTranslation('buyer')
  return <div className="min-w-0 flex-1">
    <Link to="/shop/products/$id" params={{ id: String(item.productId) }} className="font-medium hover:underline">
      {item.name || t('unit') + ' #' + item.productId}
    </Link>
    <p className="text-[13px] text-kumo-subtle">{item.valid ? [item.sku, '¥' + item.price].filter(Boolean).join(' · ') : t('notValid')}</p>
  </div>
}

export const Cart = ({ data: initial }: { data: CartData }) => {
  const [data, setCart] = useState(initial)
  const { t } = useTranslation('buyer')
  const { account, run, busy, refresh, request } = useBuyer()
  const [ids, select] = useState<number[]>([])
  const change = (line: Line, quantity: number) => run(async () => {
    const body = { id: line.id, expected: line.quantity }
    if (quantity > 0) await request('quantity', { ...body, quantity })
    else await request('remove', body)
    // Keep the checked lines within this buyer session, dropping lines the store removed or invalidated.
    try {
      const cart = await request('cart')
      setCart(cart)
      select(previous => previous.filter(id => cart.items.some(row => row.id === id && row.valid)))
    } catch {
      refresh()
    }
  })
  const selected = data.items.filter(item => item.valid && ids.includes(item.id))
  const count = selected.reduce((sum, item) => sum + item.quantity, 0)
  const sum = selected.reduce((total, item) => total + cents(item.total), 0)
  return <div className="space-y-5">
    {!data.items.length && !data.other && <p className={panel}>{t('empty')}</p>}
    {data.other && <p>{t('moreItems')} <Store path="cart" /></p>}
    {data.items.map(item => <div key={item.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-kumo-line pb-4">
      <div className="flex w-full min-w-0 items-center gap-3 @xl:flex-1">
        {account.features.checkout && <input type="checkbox" className="size-4 shrink-0 cursor-pointer" aria-label={[item.name || t('unit'), item.sku].filter(Boolean).join(' · ')}
          checked={ids.includes(item.id)} disabled={busy || !item.valid || (ids.length >= 50 && !ids.includes(item.id))}
          onChange={e => select(e.target.checked ? [...ids, item.id] : ids.filter(n => n !== item.id))} />}
        <ItemName item={item} />
      </div>
      <div role="group" aria-label={t('quantity')} className="inline-flex items-center gap-1">
        <Button className="!px-2" disabled={busy || !item.valid || item.quantity <= 1} aria-label={t('decrease', { name: item.name || t('unit') })}
          onClick={() => change(item, item.quantity - 1)}><Minus /></Button>
        <span className="min-w-7 text-center tabular-nums">{item.quantity}</span>
        <Button className="!px-2" disabled={busy || !item.valid || item.quantity >= 32767} aria-label={t('increase', { name: item.name || t('unit') })}
          onClick={() => change(item, item.quantity + 1)}><Plus /></Button>
      </div>
      <span className="ml-auto font-medium tabular-nums">{item.valid && '¥' + item.total}</span>
      <Button className="!px-2" aria-label={t('removeItem', { name: item.name || t('unit') })} disabled={busy} onClick={() => change(item, 0)}><Trash size={16} /></Button>
    </div>)}
    {data.items.length > 0 && account.features.checkout && <div className="flex flex-wrap items-center justify-between gap-4">
      <div role="status"><p className="text-xs text-kumo-subtle">{t('selected', { count })}</p>
        <p>{t('estimate')} <strong className="ml-2 text-lg tabular-nums">¥{(sum / 100).toFixed(2)}</strong></p>
      </div>
      {count && !busy ? <Link to="/shop/checkout" state={{ shopSelection: ids }} className={primary}>{t('checkout')}</Link> :
        <Button tone="primary" disabled>{t('checkout')}</Button>}
    </div>}
  </div>
}

const Quote = ({ data, renew }: { data: BuyerResult<'quote'>; renew: () => void }) => {
  const { t, i18n } = useTranslation('buyer')
  const { busy, run, request } = useBuyer()
  const expired = useExpired(data.expires)
  const navigate = useNavigate()
  return <section className={panel}>
    <h2 className="font-semibold">{t('summary')}</h2>
    {data.items.map(item => <div className="flex items-center gap-4" key={item.id}>
      <ItemName item={item} /><span>× {item.quantity}</span><span>¥{item.total}</span>
    </div>)}
    <dl className="space-y-2 border-t border-kumo-line pt-4 tabular-nums">
      {(['subtotal', 'savings', 'first', 'coupon', 'deduction', 'shipping', 'amount'] as const).map(key => {
        const discount = !['subtotal', 'shipping', 'amount'].includes(key)
        if (discount && data[key] === '0.00') return null
        return <div key={key} className={'flex justify-between gap-4 ' + (key === 'amount' ? 'text-lg font-semibold' : '')}>
          <dt>{t(key)}{key === 'deduction' && ' (' + data.points + ')'}</dt><dd>{discount && '−'}¥{data[key]}</dd>
        </div>
      })}
    </dl>
    {expired ? <div role="alert" className="space-y-3">
      <p>{t('quoteExpired')}</p>
      <Button disabled={busy} onClick={renew}>{t('refresh')}</Button>
    </div> : <>
    <p className="text-xs text-kumo-subtle">{t('until', { time: new Date(data.expires * 1000).toLocaleTimeString(i18n.language) })}</p>
    <Button tone="primary" className="w-full" disabled={busy} onClick={() => run(async () => {
      const { ref } = await request('create', { quoteId: data.id })
      await navigate({ to: '/shop/orders/$orderId', params: { orderId: ref }, replace: true })
    })}>{t('create')}</Button>
    </>}
  </section>
}

const Options = ({ addresses, cartIds }: { addresses: BuyerResult<'addresses'>['items']; cartIds: number[] }) => {
  const { t } = useTranslation('buyer')
  const { busy, refresh } = useBuyer()
  const [addressId, setAddress] = useState(addresses[0]?.id)
  const [couponId, setCoupon] = useState(0)
  const [revision, renew] = useState(0)
  const [useIntegral, setPoints] = useState(false)
  const options = { cartIds, addressId, couponId: 0, useIntegral }
  return <div className="grid grid-cols-1 items-start gap-6 @2xl:grid-cols-2">
    <section className={panel}>
      {addressId ? <div className="space-y-2"><p className="font-medium">{t('address')}</p>
        <Select disabled={busy} aria-label={t('address')} className={selectStyle} value={String(addressId)}
          renderValue={value => addresses.find(row => String(row.id) === value)?.label ?? ''}
          onValueChange={value => { setAddress(Number(value)); setCoupon(0) }}>
          {addresses.map(row => <Select.Option className={optionStyle} key={row.id} value={String(row.id)}>{row.label}</Select.Option>)}
        </Select>
      </div> : <p>{t('noAddress')}</p>}
      <div className="flex flex-wrap items-center gap-3"><Store path="user/address">{t('addresses')}</Store>
        <Button disabled={busy} onClick={refresh}>{t('refresh')}</Button></div>
      {addressId && <>
        <ReadBuyer action="coupons" values={options}>{data => <div className="space-y-2"><p className="font-medium">{t('coupon')}</p>
          <Select disabled={busy} aria-label={t('coupon')} className={selectStyle} value={String(couponId)}
            renderValue={value => data.items.find(item => String(item.id) === value)?.label ?? t('none')}
            onValueChange={value => setCoupon(Number(value))}>
            <Select.Option value="0">{t('none')}</Select.Option>
            {data.items.map(item => <Select.Option className={optionStyle} key={item.id} value={String(item.id)}>{item.label}</Select.Option>)}
          </Select>
        </div>}</ReadBuyer>
        <label className="flex items-center gap-2"><input className="size-4" type="checkbox" checked={useIntegral} disabled={busy}
          onChange={e => { setPoints(e.target.checked); setCoupon(0) }} />{t('points')}</label>
      </>}
      <p className="text-[13px] text-kumo-subtle">{t('conditions')}</p>
    </section>
    {addressId && <ReadBuyer key={revision} action="quote" values={{ ...options, couponId }}>
      {quote => <Quote data={quote} renew={() => renew(n => n + 1)} />}
    </ReadBuyer>}
  </div>
}

export const Checkout = () => {
  const { t } = useTranslation('buyer')
  const ids = useRouterState({ select: s => s.location.state.shopSelection })
  if (!Array.isArray(ids) || !ids.length || ids.length > 50 || !ids.every(id => Number.isSafeInteger(id) && id > 0)) {
    return <div className={panel}><p>{t('noSelection')}</p><Link className={primary} to="/shop/cart">{t('cart')}</Link></div>
  }
  return <ReadBuyer action="addresses">{addresses => <Options addresses={addresses.items} cartIds={ids} />}</ReadBuyer>
}
