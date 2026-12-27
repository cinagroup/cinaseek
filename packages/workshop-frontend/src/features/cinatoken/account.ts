import {
  grantId,
  readTokenReceipt,
  readTokenStatus,
  readTokenUsage,
  TOKEN_API,
  type TokenStatus,
  type TokenUsage,
} from '@gadgets/workshop-shared/cinatoken'
import { tokenSite } from './navigation'
import { rememberTransaction, takeReceipt } from './consent'

export type AccountData = { account: TokenStatus; csrf: string; usage?: TokenUsage }

const request = async (path: string, signal: AbortSignal, csrf?: string, input?: object) => {
  const response = await fetch(TOKEN_API + '/' + path, {
    credentials: 'same-origin',
    cache: 'no-store',
    redirect: 'error',
    signal,
    ...(csrf && {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CinaToken-CSRF': csrf },
      body: JSON.stringify(input),
    }),
  })
  if (!response.ok || !response.headers.get('content-type')?.startsWith('application/json'))
    throw new Error('Account unavailable')
  return (await response.json()) as Record<string, unknown>
}

/** Read the current session without consuming the account page's one-time confirmation. */
export const readAccount = async (signal: AbortSignal) => {
  const result = await request('status', signal)
  const account = readTokenStatus(result)
  const csrf = result.csrf
  if (typeof csrf !== 'string' || !/^[0-9a-f]{64}$/.test(csrf)) throw new Error('Invalid session')
  if (signal.aborted) throw signal.reason
  return { account, csrf }
}

export const loadAccount = async (usage: boolean, signal: AbortSignal): Promise<AccountData> => {
  const { account, csrf } = await readAccount(signal)
  if (account.status === 'approved') {
    const receipt = takeReceipt(account.id)
    if (receipt) {
      if ((await request('complete', signal, csrf, receipt)).ok !== true) throw new Error('Connection failed')
      return loadAccount(usage, signal)
    }
  }
  if (usage && account.status === 'active') {
    const data = await request('usage', signal, csrf, { id: account.id })
    return { account, csrf, usage: readTokenUsage(data, account.id) }
  }
  return { account, csrf }
}

export const beginLink = async (data: AccountData, signal: AbortSignal) => {
  if (!tokenSite) throw new Error('Portal unavailable')
  const { transaction } = await request('start', signal, data.csrf, {})
  if (signal.aborted || typeof transaction !== 'string' || !grantId.test(transaction))
    throw new Error('Invalid transaction')
  rememberTransaction(transaction)
  location.assign(tokenSite + '/account?seek=' + transaction)
}

export const disconnect = async ({ account, csrf }: AccountData, signal: AbortSignal) => {
  if (account.status === 'unlinked') return
  if ((await request('disconnect', signal, csrf, { id: account.id })).ok !== true)
    throw new Error('Disconnect failed')
}

export const loadReceipt = async (generation: string, signal: AbortSignal) => {
  const operation = generation.slice(4)
  if (!generation.startsWith('gen-') || !grantId.test(operation)) throw new Error('Invalid request')
  const { account, csrf } = await readAccount(signal)
  if (account.status !== 'active') throw new Error('Account unavailable')
  const data = await request('receipt', signal, csrf, { id: account.id, operation })
  return readTokenReceipt(data, account.id, operation)
}
