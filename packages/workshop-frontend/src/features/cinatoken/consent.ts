import { grantId } from '@gadgets/workshop-shared/cinatoken'

const key = 'cinatoken.pending'
type Receipt = { id: string; confirmation: string }

/**
 * Read before initializing the router, analytics or error reporting. Never persist a receipt.
 */
export const parseReceipt = (hash: string, expected: string | null): Receipt | null => {
  const match = /^#cinatoken=([\da-f-]+)\.([\da-f-]+)$/.exec(hash)
  if (!match || match[1] !== expected || !grantId.test(match[1]) || !grantId.test(match[2])) return null
  return { id: match[1], confirmation: match[2] }
}

let receipt: Receipt | null = null
if (
  typeof window !== 'undefined' &&
  location.pathname === '/token/account' &&
  location.hash.startsWith('#cinatoken=')
) {
  const hash = location.hash
  history.replaceState(history.state, '', location.pathname)
  try {
    receipt = parseReceipt(hash, sessionStorage.getItem(key))
    sessionStorage.removeItem(key)
  } catch {
    /* No tab storage means the initiating browser cannot be verified. */
  }
}

export const takeReceipt = (id: string) => {
  const current = receipt
  receipt = null
  return current?.id === id ? current : null
}

export const rememberTransaction = (id: string) => {
  if (!grantId.test(id)) throw new TypeError('Invalid transaction')
  sessionStorage.setItem(key, id)
}
