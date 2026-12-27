import { useState } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import type { BuyerResult } from '@gadgets/workshop-shared/shop-buyer'
import { WorkshopButton as Button } from '../../components/WorkshopControls'
import { ReadBuyer, inputStyle, linkStyle, panel, useBuyer, useExpired } from '../../features/shop/BuyerSession'
import { useTranslation } from '../../i18n'

type Order = BuyerResult<'orders'>['items'][number]
type Refund = BuyerResult<'refunds'>['items'][number]

type OrderLine = BuyerResult<'detail'>['items'][number]

const LineName = ({ line, index }: { line: OrderLine; index: number }) => {
  const { t } = useTranslation('buyer')
  return <bdi>{[line.name || t('unit') + ' #' + (line.id || index + 1), line.sku].filter(Boolean).join(' · ')}</bdi>
}

const Summary = ({ row }: { row: Order | Refund }) => {
  const { t, i18n } = useTranslation('buyer')
  const status = 'paid' in row
    ? row.status < 0 ? 'closed' : !row.paid ? 'unpaid' : row.status === 1 ? 'shipped'
      : row.status === 2 || row.status === 3 ? 'complete' : 'paid'
    : row.cancelled ? 'cancelled' : row.status === 3 ? 'rejected' : row.status === 4 ? 'returning'
      : row.status === 5 ? 'transit' : row.status === 6 ? 'refunded' : 'pending'
  return <div className="flex flex-wrap items-center justify-between gap-3">
    <div>
      <p className="font-medium text-kumo-strong"><bdi>{row.ref}</bdi></p>
      <p className="text-xs text-kumo-subtle">{new Date(row.created * 1000).toLocaleString(i18n.language)}</p>
    </div>
    <div className="flex flex-wrap items-center gap-4">
      <span>{t(status)}</span><bdi className="font-semibold tabular-nums">¥{row.amount}</bdi>
    </div>
  </div>
}

const OrderLink = ({ row }: { row: Order }) =>
  <Link to="/shop/orders/$orderId" params={{ orderId: row.ref }} className={panel + ' block hover:bg-kumo-tint'}>
    <Summary row={row} />
  </Link>

export const OrderList = () => {
  const [page, setPage] = useState(1)
  const { t } = useTranslation('buyer')
  return <ReadBuyer action="orders" values={{ page }}>{({ items }) => <>
    {items.map(row => <OrderLink key={row.ref} row={row} />)}
    {!items.length && <p>{t('noOrders')}</p>}
    <div className="flex items-center gap-3">
      <Button disabled={page === 1} onClick={() => setPage(page - 1)}>{t('previous')}</Button>
      {page}
      <Button disabled={items.length < 15 || page >= 1000} onClick={() => setPage(page + 1)}>{t('next')}</Button>
    </div>
  </>}</ReadBuyer>
}

const Tracking = ({ reference, reverse }: { reference: string; reverse: boolean }) => {
  const [visible, show] = useState(false)
  const { t } = useTranslation('buyer')
  return <section className={panel}>
    <Button aria-expanded={visible} onClick={() => show(!visible)}>{t('tracking')}</Button>
    {visible && <ReadBuyer action="tracking" values={{ ref: reference, reverse }}>{({ items }) => <>
      {!items.length && <p>{t('noEvents')}</p>}
      {items.map(({ carrier, number, events }, index) => <div key={index}>
        <h3 className="font-semibold">{carrier} · <bdi>{number}</bdi></h3>
        {!events.length && <p>{t('noEvents')}</p>}
        <ol>{events.map((event, i) => <li key={i}><time className="text-kumo-subtle">{event.time}</time> {event.content}</li>)}</ol>
      </div>)}
    </>}</ReadBuyer>}
  </section>
}

const Cashier = ({ data }: { data: BuyerResult<'cashier'> }) => {
  const { t, i18n } = useTranslation('buyer')
  const { run, request, busy, refresh } = useBuyer()
  const [confirm, setConfirm] = useState(false)
  const expired = useExpired(data.expires)
  if (!data.paid && expired) return <div role="alert" className={panel}>
    <p>{t('payExpired')}</p>
    <Button disabled={busy} onClick={refresh}>{t('refresh')}</Button>
  </div>
  if (data.paid || !data.payable) return <p>{t(data.paid ? 'paid' : 'unavailable')}</p>
  return <section className={panel}>
    <p>{t('amount')} · ¥{data.amount}</p>
    {data.expires > 0 && <p className="text-kumo-subtle">{t('until', {
      time: new Date(data.expires * 1000).toLocaleString(i18n.language),
    })}</p>}
    {confirm ? <div className="flex flex-wrap gap-3">
      <Button tone="primary" disabled={busy} onClick={() => run(async () => {
        await request('pay', { ref: data.ref, amount: data.amount })
        refresh()
      })}>{t('confirmPay', { amount: data.amount })}</Button>
      <Button disabled={busy} onClick={() => setConfirm(false)}>{t('cancel')}</Button>
    </div> : <Button tone="primary" disabled={busy} onClick={() => setConfirm(true)}>{t('pay')}</Button>}
  </section>
}

const Apply = ({ data }: { data: BuyerResult<'detail'> }) => {
  const { t } = useTranslation('buyer')
  const { run, request, busy } = useBuyer()
  const [mode, setMode] = useState(1)
  const [reason, setReason] = useState('')
  const [quantities, set] = useState<Record<number, number>>({})
  const navigate = useNavigate()
  const lines = data.items.filter(line => line.id && line.available)
  const items = lines.map(({ id }) => ({ id, quantity: quantities[id] ?? 0 })).filter(line => line.quantity > 0)
  const disabled = busy || !reason.trim() || !items.length || lines.some(line => {
    const quantity = quantities[line.id] ?? 0
    return !Number.isInteger(quantity) || quantity < 0 || quantity > line.available
  })
  return <details className={panel}>
    <summary className="cursor-pointer font-medium text-kumo-strong">{t('apply')}</summary>
    <form className="space-y-4" onSubmit={e => {
      e.preventDefault()
      if (disabled) return
      run(async () => {
        const { id } = await request('applyRefund', { ref: data.ref, mode, reason, items })
        await navigate({ to: '/shop/support/refunds/$ref', params: { ref: String(id) } })
      })
    }}>
      <p className="text-kumo-subtle">{t('refundHint')}</p>
      <select className={inputStyle} aria-label={t('refundType')} disabled={busy} value={mode} onChange={e => setMode(Number(e.target.value))}>
        <option value={1}>{t('only')}</option><option value={2}>{t('return')}</option>
      </select>
      {lines.map((line, index) => <label key={line.id} className="grid grid-cols-[minmax(0,1fr)_5rem] items-center gap-3">
        <span className="min-w-0"><LineName line={line} index={index} /> · {t('quantity')} (0–{line.available})</span>
        <input className={inputStyle} disabled={busy} type="number" min={0} step={1} max={line.available} required
          defaultValue={0} onChange={e => set({ ...quantities, [line.id]: e.target.valueAsNumber })} />
      </label>)}
      <label className="block">{t('reason')}
        <textarea disabled={busy} className={inputStyle} maxLength={255} required value={reason} onChange={e => setReason(e.target.value)} />
      </label>
      <p className="text-kumo-subtle">{t('evidence')}</p>
      <Button type="submit" tone="primary" disabled={disabled}>{t('send')}</Button>
    </form>
  </details>
}

export const OrderDetail = ({ data }: { data: BuyerResult<'detail'> }) => {
  const { t } = useTranslation('buyer')
  const { account } = useBuyer()
  return <>
    <section className={panel}>
      <Summary row={data} />
      {data.items.map((line, i) => <p key={i}><LineName line={line} index={i} /> × {line.quantity}</p>)}
      {!!data.refundStatus && account.features.refunds && <Link className={linkStyle} to="/shop/support/refunds">{t('refunds')}</Link>}
    </section>
    {!data.paid && !data.status && account.features.payment &&
      <ReadBuyer action="cashier" values={{ ref: data.ref }}>{row => <Cashier data={row} />}</ReadBuyer>}
    {!!data.parts.length && <section className="space-y-3">
      <h2 className="font-semibold">{t('parts')}</h2>
      {data.parts.map(row => <OrderLink key={row.ref} row={row} />)}
    </section>}
    {data.tracking && <Tracking reference={data.ref} reverse={false} />}
    {data.refundable && account.features.refunds && <Apply data={data} />}
  </>
}

export const RefundList = () => {
  const { t } = useTranslation('buyer')
  return <ReadBuyer action="refunds">{({ items, more }) => <>
    {!items.length && <p>{t('noRefunds')}</p>}
    {items.map(row => <Link to="/shop/support/refunds/$ref" params={{ ref: String(row.id) }}
      className={panel + ' block hover:bg-kumo-tint'} key={row.id}><Summary row={row} /></Link>)}
    {more && <p>{t('more')}</p>}
  </>}</ReadBuyer>
}

export const RefundDetail = ({ data }: { data: BuyerResult<'refund'> }) => {
  const { t } = useTranslation('buyer')
  const { run, request, busy, refresh } = useBuyer()
  const [confirm, setConfirm] = useState(false)
  return <>
    <section className={panel}>
      <Summary row={data} />
      <Link className={linkStyle} to="/shop/orders/$orderId" params={{ orderId: data.order }}>{data.order}</Link>
      <p>{t('reason')} · {data.reason}</p>
      <p className="text-kumo-subtle">{t('evidence')}</p>
      {data.cancel && (confirm ? <div className="flex flex-wrap gap-3">
        <Button tone="danger" disabled={busy} onClick={() => run(async () => {
          await request('cancelRefund', { id: data.id })
          refresh()
        })}>{t('confirmCancel')}</Button>
        <Button disabled={busy} onClick={() => setConfirm(false)}>{t('cancel')}</Button>
      </div> : <Button disabled={busy} onClick={() => setConfirm(true)}>{t('cancelRefund')}</Button>)}
    </section>
    {data.tracking && <Tracking reference={String(data.id)} reverse />}
  </>
}
