import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import type { BuyerAction, BuyerResult } from '@gadgets/workshop-shared/shop-buyer'
import { useAuthenticatedApi } from '../../AuthContext'
import { useTranslation } from '../../i18n'
import { WorkshopButton as Button } from '../../components/WorkshopControls'
import { beginAccessLogin } from '../../accessSession'
import { StoreLink } from './ShopCards'
import { ShopPending } from './ShopStatus'
import { BuyerError, clearBuyerReceipt, messageKey, openBuyer, readBuyerReceipt, type BuyerSession } from './buyer'

export const panel = 'min-w-0 rounded-xl border border-kumo-line bg-kumo-base p-4 sm:p-5 space-y-4'
export const inputStyle = 'w-full min-w-0 max-w-full rounded-lg border border-kumo-line bg-kumo-base px-3 py-2 text-sm text-kumo-default'
export const linkStyle = 'inline-flex items-center gap-1 font-medium underline underline-offset-4 hover:text-kumo-strong'
export const primary = 'inline-flex min-h-10 items-center justify-center rounded-lg bg-kumo-contrast px-4 text-sm font-medium text-kumo-inverse hover:bg-kumo-strong'

type Actions = BuyerSession & {
  busy: boolean
  refresh: () => void
  run: (action: () => Promise<void>) => void
}
const Context = createContext<Actions | null>(null)
export const useBuyer = () => {
  const value = useContext(Context)
  if (!value) throw new Error('Missing Shop session')
  return value
}

export const Store = ({ path = '', children }: { path?: string; children?: ReactNode }) => {
  const { account } = useBuyer()
  const { t } = useTranslation('buyer')
  return <a href={account.store + '/' + path} target="_blank" rel="noopener noreferrer" className={linkStyle}>
    {children ?? t('original')} <span aria-hidden>↗</span>
  </a>
}

/** Hide expired quotes and payment actions in idle tabs. The store rechecks on submit. */
export const useExpired = (expires: number) => {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!expires || now >= expires * 1000) return
    const delay = Math.max(0, expires * 1000 - Date.now() + 50)
    const timer = window.setTimeout(() => setNow(Date.now()), Math.min(delay, 2_000_000_000))
    return () => window.clearTimeout(timer)
  }, [expires, now])
  return expires > 0 && now >= expires * 1000
}

const Problem = ({ error, retry }: { error: unknown; retry: () => void }) => {
  const { t } = useTranslation(['buyer', 'shop'])
  const login = error instanceof BuyerError && error.code === 'LOGIN'
  return <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl bg-kumo-tint p-3 text-sm">
    {login ? t('shop:expired') : t(messageKey(error))}
    <Button onClick={login ? () => beginAccessLogin() : retry}>{login ? t('shop:signIn') : t('refresh')}</Button>
  </div>
}

const Active = ({ session, refresh, children }: { session: BuyerSession; refresh: () => void; children: ReactNode }) => {
  const { t } = useTranslation('buyer')
  const lock = useRef(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>()
  const [pending, setPending] = useState(() => readBuyerReceipt(session.version))
  const [checked, setChecked] = useState(false)
  const [recovered, setRecovered] = useState(false)
  const run = useCallback((action: () => Promise<void>) => {
    if (lock.current) return
    lock.current = true
    setError(undefined)
    setBusy(true)
    void action().catch(reason => {
      setPending(readBuyerReceipt(session.version))
      setError(reason)
    }).finally(() => { lock.current = false; setBusy(false) })
  }, [session.version])
  const verify = async () => {
    const receipt = await session.request('receipt', { operationId: pending })
    if (receipt) {
      clearBuyerReceipt()
      setRecovered(true)
    }
    setChecked(true)
  }
  if (error instanceof BuyerError && (error.code === 'LOGIN' || messageKey(error) === 'invalid')) {
    return <><Problem error={error} retry={refresh} /><StoreLink /></>
  }
  return <Context.Provider value={{ ...session, refresh, run, busy }}>
    {error !== undefined && (!pending || !(error instanceof BuyerError && error.code === 'UNKNOWN')) &&
      <Problem error={error} retry={refresh} />}
    {pending ? <section className={panel} role="status">
      <p>{t(recovered ? 'recovered' : 'uncertain')}</p>
      <code className="break-all text-xs">{pending}</code>
      <div className="flex flex-wrap items-center gap-3">
        <Button disabled={busy} onClick={recovered ? refresh : () => run(verify)}>{t(recovered ? 'refresh' : 'receipt')}</Button>
        <Store path="order" />
        {checked && !recovered && <Button disabled={busy} onClick={() => { clearBuyerReceipt(); refresh() }}>{t('verified')}</Button>}
      </div>
    </section> : children}
  </Context.Provider>
}

export const BuyerBoundary = ({ children }: { children: ReactNode }) => {
  const { authenticatedApi } = useAuthenticatedApi()
  const [attempt, retry] = useState(0)
  const refresh = useCallback(() => retry(n => n + 1), [])
  const [state, set] = useState<{ owner: typeof authenticatedApi; attempt: number; session?: BuyerSession; error?: unknown }>()
  useEffect(() => {
    const controller = new AbortController()
    const current = { owner: authenticatedApi, attempt }
    void openBuyer(controller.signal).then(
      session => { if (!controller.signal.aborted) set({ ...current, session }) },
      error => { if (!controller.signal.aborted) set({ ...current, error }) },
    )
    const restore = (event: PageTransitionEvent) => { if (event.persisted) refresh() }
    window.addEventListener('pageshow', restore)
    return () => {
      window.removeEventListener('pageshow', restore)
      controller.abort()
    }
  }, [attempt, authenticatedApi, refresh])
  if (state?.owner !== authenticatedApi || state.attempt !== attempt) return <ShopPending />
  if (!state.session) return <><Problem error={state.error} retry={refresh} /><StoreLink /></>
  return <Active key={attempt} session={state.session} refresh={refresh}>{children}</Active>
}

type Read = Exclude<BuyerAction, 'account' | 'connect' | 'confirmLink' | 'disconnect' | 'cancelLink' |
  'receipt' | 'add' | 'quantity' | 'remove' | 'create' | 'pay' | 'applyRefund' | 'cancelRefund'>
export const ReadBuyer = <A extends Read>({ action, values = {}, children }: {
  action: A; values?: object; children: (data: BuyerResult<A>) => ReactNode
}) => {
  const { request, refresh } = useBuyer()
  const key = JSON.stringify(values)
  const [state, set] = useState<{ key: string; data?: BuyerResult<A>; error?: unknown }>()
  useEffect(() => {
    const controller = new AbortController()
    void request(action, JSON.parse(key), controller.signal).then(
      data => { if (!controller.signal.aborted) set({ key, data }) },
      error => { if (!controller.signal.aborted) set({ key, error }) },
    )
    return () => controller.abort()
  }, [key, action, request])
  if (state?.key !== key) return <ShopPending />
  if (!state.data) return <Problem error={state.error} retry={refresh} />
  return children(state.data)
}

export const ConnectPrompt = () => {
  const { t } = useTranslation('buyer')
  return <div className={panel}><p>{t('scope')}</p>
    <Link to="/shop/account" className={primary}>{t('link')}</Link>
  </div>
}
