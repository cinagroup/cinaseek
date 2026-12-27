import { SHOP_API } from '@gadgets/workshop-shared/shop'
import { buyerResults, hasBuyerReceipt, type BuyerAction } from '@gadgets/workshop-shared/shop-buyer'

const key = 'cinaseek:shop:pending-v1'
export const clearBuyerReceipt = () => {
  try { sessionStorage.removeItem(key) } catch { /* Storage may be unavailable. */ }
}
export const readBuyerReceipt = (version?: string) => {
  try {
    const [owner, id] = (sessionStorage.getItem(key) ?? '').split('/')
    return owner === version && /^[a-f0-9-]{36}$/.test(id) ? id : undefined
  } catch { return undefined }
}

export class BuyerError extends Error {
  get code() { return this.message }
}
export const messageKey = (error: unknown) => {
  switch (error instanceof BuyerError ? error.code : '') {
    case 'SHOP_LINK_REQUIRED': case 'SHOP_LINK_REVOKED': case 'SESSION_CHANGED': return 'invalid'
    case 'LINK_CONFLICT': return 'conflict'
    case 'LINK_EXPIRED': return 'expired'
    case 'LIMITED': return 'limited'
    case 'USE_STORE': case 'DISABLED': case 'CLOSED': return 'disabled'
    case 'NOT_FOUND': case 'ITEM_UNAVAILABLE': return 'unavailable'
    case 'CART_CHANGED': case 'QUOTE_CHANGED': case 'PAYMENT_CHANGED': return 'changed'
    case 'UNKNOWN': return 'uncertain'
    default: return 'error'
  }
}

const send = async (action: BuyerAction, csrf: string, body: object, signal: AbortSignal) => {
  const response = await fetch(`${SHOP_API}/buyer/${action}`, {
    credentials: 'same-origin', cache: 'no-store', redirect: 'manual',
    signal: AbortSignal.any([signal, AbortSignal.timeout(22_000)]),
    ...(action === 'account' ? {} : { method: 'POST', body: JSON.stringify(body),
      headers: { 'Content-Type': 'application/json', 'X-Shop-CSRF': csrf } }),
  })
  if (response.type === 'opaqueredirect' || response.status === 401) throw new BuyerError('LOGIN')
  if (response.status >= 500 || !response.headers.get('content-type')?.startsWith('application/json')) {
    throw new BuyerError('UNKNOWN')
  }
  const json: { error?: string; data?: unknown; csrf?: string } = await response.json()
  if (!response.ok) throw new BuyerError(typeof json.error === 'string' ? json.error : 'UNKNOWN')
  return json
}

export const openBuyer = async (signal: AbortSignal) => {
  const { csrf, data } = await send('account', '', {}, signal)
  if (!csrf || !/^[a-f0-9]{64}$/.test(csrf)) throw new BuyerError('SESSION_CHANGED')
  const account = buyerResults.account(data)
  const version = account.link?.version
  const request = async <A extends Exclude<BuyerAction, 'account'>, T = ReturnType<typeof buyerResults[A]>>(
    action: A, values: object = {}, abort = signal,
    decode: (raw: unknown) => T = buyerResults[action] as (raw: unknown) => T,
  ) => {
    const paired = !['connect', 'confirmLink', 'cancelLink'].includes(action)
    if (paired && !version) throw new BuyerError('SHOP_LINK_REQUIRED')
    const operationId = hasBuyerReceipt(action) ? crypto.randomUUID() : undefined
    if (operationId) {
      if (readBuyerReceipt(version)) throw new BuyerError('UNKNOWN')
      sessionStorage.setItem(key, version + '/' + operationId)
    }
    const clear = () => {
      if (operationId && readBuyerReceipt(version) === operationId) clearBuyerReceipt()
    }
    try {
      const result = await send(action, csrf, { ...values, ...(paired && { version }),
        ...(operationId && { operationId }) }, abort)
      const parsed = decode(result.data)
      clear()
      return parsed
    } catch (e) {
      if (!operationId) throw e
      if (e instanceof BuyerError && e.code !== 'UNKNOWN' && e.code !== 'OPERATION_CONFLICT') {
        clear()
        throw e
      }
      throw new BuyerError('UNKNOWN')
    }
  }
  return { account, request, version }
}

export type BuyerSession = Awaited<ReturnType<typeof openBuyer>>
