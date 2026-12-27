import { useEffect, useRef, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { ArrowSquareOut, ArrowsClockwise, LinkSimple, ShieldCheck } from '@phosphor-icons/react'
import type { TokenStatus, TokenUsage } from '@gadgets/workshop-shared/cinatoken'
import { WorkshopButton } from '../../components/WorkshopControls'
import { useDocumentTitle } from '../../useDocumentTitle'
import { useTranslation } from '../../i18n'
import { tokenSite } from '../../features/cinatoken/navigation'
import { beginLink, disconnect, loadAccount, type AccountData } from '../../features/cinatoken/account'

const amount = (value: string | null, currency: string) =>
  value === null ? '—' : currency + ' ' + value.slice(0, -4) + value.slice(-4).replace(/0+$/, '')

const when = (time: string | number) => {
  const date = new Date(time)
  return Number.isFinite(+date) ? date.toLocaleString() : '—'
}

const Balance = ({ account }: { account: Extract<TokenStatus, { status: 'active' }> }) => {
  const { t } = useTranslation('token')
  const balance =
    account.budget === 'unlimited' ? t('unlimited') : amount(account.remaining, account.currency)
  return (
    <>
      <dl className="grid gap-3 @2xl:grid-cols-3">
        {(
          [
            ['remaining', balance],
            ['spent', amount(account.spent, account.currency)],
            ['wallet', amount(account.wallet, account.currency)],
          ] as const
        ).map(([key, value]) => (
          <div key={key} className="rounded-2xl border border-kumo-line p-5">
            <dt className="text-sm text-kumo-subtle">{t(key)}</dt>
            <dd className="mt-3 break-words text-2xl font-semibold tabular-nums text-kumo-strong">{value}</dd>
          </div>
        ))}
      </dl>
      {account.keyUnavailable && (
        <p role="alert" className="mt-4 text-sm text-kumo-danger">
          {t('keyUnavailable')}
        </p>
      )}
      {account.chat && (
        <dl className="mt-5 flex flex-wrap justify-between gap-2 border-b border-kumo-line pb-3 text-sm">
          <dt>{t('keyLimit')}</dt>
          <dd className="tabular-nums">
            {account.keyLimit === null ? t('unlimited') : amount(account.keyLimit, account.currency)}
            {account.keyLimit && ' · ' + t(account.keyReset ?? 'lifetime')}
          </dd>
        </dl>
      )}
      <p className="my-4 text-sm leading-6 text-kumo-subtle">
        {t('budgetNote')} {account.resetAt && t('resetTime', { date: when(account.resetAt) })}
      </p>
    </>
  )
}

const Activity = ({ usage }: { usage: TokenUsage }) => {
  const { t } = useTranslation('token')
  return (
    <section>
      <p className="mb-4 text-sm leading-6 text-kumo-subtle">{t('settled')}</p>
      {!usage.logs.length && <p className="py-5 text-sm">{t('noUsage')}</p>}
      <ol>
        {usage.logs.map((log) => (
          <li
            key={log.id}
            className="flex flex-wrap items-center justify-between gap-3 border-t border-kumo-line py-4 text-sm"
          >
            <div className="min-w-0 flex-1">
              <p className="break-all font-medium">{log.modelId ?? '—'}</p>
              <p className="mt-1 text-xs text-kumo-subtle">
                {when(log.createdAt)} · {log.totalTokens.toLocaleString()} tokens
              </p>
              <p className="mt-1 break-all font-mono text-xs text-kumo-subtle">{log.id}</p>
            </div>
            <span className="font-medium tabular-nums">{amount(log.amount, usage.currency)}</span>
          </li>
        ))}
      </ol>
    </section>
  )
}

export const AccountPage = ({ view }: { view: 'account' | 'usage' }) => {
  const { t } = useTranslation('token')
  const native = /CinaSeek(?:Desktop|Mobile)\//.test(navigator.userAgent)
  const title = view === 'usage' ? t('usage') : t('accountTitle')
  useDocumentTitle(title)
  const [data, setData] = useState<AccountData>()
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [attempt, reload] = useState(0)
  const [confirmId, setConfirmId] = useState('')
  const current = useRef<AbortController | null>(null)
  const refresh = () => reload((n) => n + 1)

  useEffect(() => {
    const ctl = new AbortController()
    current.current = ctl
    setData(undefined)
    setFailed(false)
    setConfirmId('')
    setBusy(false)
    const timeout = setTimeout(() => ctl.abort(), 30_000)
    let mounted = true
    let reading = true
    let refreshAfterRead = false
    const onShow = () => {
      if (document.visibilityState !== 'visible' || current.current !== ctl) return
      // A foreground event must not abort a one-time confirmation already in flight.
      if (reading) refreshAfterRead = true
      else refresh()
    }
    document.addEventListener('visibilitychange', onShow)
    // Desktop shells can stay visible behind the user's system browser.
    if (native) window.addEventListener('focus', onShow)
    void loadAccount(view === 'usage', ctl.signal)
      .then((result) => {
        if (mounted) setData(result)
      })
      .catch(() => {
        if (mounted) setFailed(true)
      })
      .finally(() => {
        clearTimeout(timeout)
        reading = false
        if (mounted && refreshAfterRead && current.current === ctl) refresh()
      })
    return () => {
      mounted = false
      clearTimeout(timeout)
      current.current?.abort()
      document.removeEventListener('visibilitychange', onShow)
      if (native) window.removeEventListener('focus', onShow)
    }
  }, [attempt, native, view])

  const act = async (start: boolean) => {
    if (!data || busy) return
    setBusy(true)
    const ctl = new AbortController()
    current.current = ctl
    const timer = setTimeout(() => ctl.abort(), 16_000)
    try {
      if (start) await beginLink(data, ctl.signal)
      else {
        await disconnect(data, ctl.signal)
        refresh()
      }
    } catch {
      setData(undefined)
      setFailed(true)
      setBusy(false)
    } finally {
      clearTimeout(timer)
    }
  }

  const account = data?.account
  const external = view === 'usage' ? '/account/activity' : '/account'
  return (
    <div className="@container mx-auto w-full max-w-[1050px] px-4 py-7 text-kumo-default sm:px-8 md:py-9 lg:px-10">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight text-kumo-strong sm:text-[28px]">{title}</h1>
        <WorkshopButton
          aria-label={t('refresh')}
          title={t('refresh')}
          onClick={refresh}
          disabled={busy || (!failed && !data)}
        >
          <ArrowsClockwise size={16} />
        </WorkshopButton>
      </header>
      {failed && (
        <p role="alert" className="mb-4 text-sm text-kumo-danger">
          {t('accountError')}
        </p>
      )}
      {!failed && !account && (
        <p role="status" className="text-sm">
          {t('checking')}
        </p>
      )}
      {native && account?.status !== 'active' && (
        <p className="mb-5 text-sm text-kumo-subtle">{t('native')}</p>
      )}
      {account && (
        <section className="mb-6 rounded-2xl border border-kumo-line p-5">
          {account.status === 'active' ? (
            <>
              <h2 className="flex items-center gap-2 text-lg font-medium text-kumo-strong">
                <ShieldCheck size={21} className="shrink-0 text-kumo-brand" />
                <span className="break-all">{account.workspace}</span>
              </h2>
              <p className="mt-2 text-sm leading-6 text-kumo-subtle">
                {account.chat ? t('paid') : t('readOnly')} · {t('until', { date: when(account.expiresAt) })}
              </p>
            </>
          ) : (
            <p className="text-sm leading-6">
              {account.status === 'unlinked'
                ? t('linkNote')
                : t(account.status === 'unavailable' ? 'grantUnavailable' : account.status)}
            </p>
          )}
          <div className="mt-4 flex flex-wrap items-center gap-3">
            {(account.status === 'unlinked' || account.status === 'pending') &&
              (native ? (
                <a
                  href={tokenSite + '/api/integrations/cinaseek/v1'}
                  rel="noopener noreferrer"
                  target="_blank"
                  className="inline-flex items-center gap-2 text-sm font-medium text-kumo-brand hover:underline"
                >
                  {t('browser')}
                  <ArrowSquareOut size={16} />
                </a>
              ) : (
                <WorkshopButton tone="primary" disabled={busy} onClick={() => void act(true)}>
                  <LinkSimple className="mr-2" size={16} />
                  {account.status === 'pending' ? t('resume') : t('link')}
                </WorkshopButton>
              ))}
            {account.status === 'active' &&
              (view === 'account' ? (
                <Link className="mr-2 text-sm text-kumo-brand hover:underline" to="/token/usage">
                  {t('usage')}
                </Link>
              ) : (
                <Link className="mr-2 text-sm text-kumo-brand hover:underline" to="/token/account">
                  {t('accountTitle')}
                </Link>
              ))}
            {account.status !== 'unlinked' &&
              (confirmId === account.id ? (
                <>
                  <p className="w-full text-sm">{t('disconnectNote')}</p>
                  <WorkshopButton disabled={busy} onClick={() => setConfirmId('')}>
                    {t('cancel')}
                  </WorkshopButton>
                  <WorkshopButton disabled={busy} tone="danger" onClick={() => void act(false)}>
                    {t('disconnect')}
                  </WorkshopButton>
                </>
              ) : (
                <WorkshopButton disabled={busy} onClick={() => setConfirmId(account.id)}>
                  {t('disconnect')}
                </WorkshopButton>
              ))}
          </div>
        </section>
      )}
      {account?.status === 'active' && view === 'account' && <Balance account={account} />}
      {data?.usage && <Activity usage={data.usage} />}
      <footer className="mt-6 flex flex-wrap gap-5 text-sm text-kumo-brand">
        {(
          [
            [external, 'open'],
            ['/account/keys', 'keys'],
          ] as const
        ).map(([to, key]) => (
          <a
            key={to}
            href={tokenSite + to}
            rel="noopener noreferrer"
            target="_blank"
            className="inline-flex items-center gap-1 hover:underline"
          >
            {t(key)}
            <ArrowSquareOut size={15} />
          </a>
        ))}
      </footer>
    </div>
  )
}
