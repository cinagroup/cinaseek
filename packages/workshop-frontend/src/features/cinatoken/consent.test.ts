import { expect, it, vi, afterEach } from 'vitest'
import { parseReceipt } from './consent'
import { loadAccount } from './account'

const id = '11111111-1111-4111-8111-111111111111'
const code = '22222222-2222-4222-8222-222222222222'
const hash = '#cinatoken=' + id + '.' + code
it('accepts only an exact, tab-bound handoff', () => {
  expect(parseReceipt(hash, id)).toEqual({ id, confirmation: code })
  expect(parseReceipt(hash, code)).toBeNull()
  expect(parseReceipt(hash, null)).toBeNull()
  expect(parseReceipt(hash + '&extra', id)).toBeNull()
})
afterEach(() => vi.unstubAllGlobals())
it('allows no confirmation without a local receipt and loads no usage before consent', async () => {
  const mock = vi.fn<typeof fetch>(async () =>
    Response.json({ status: 'approved', id, expiresAt: Date.now() + 1000, csrf: 'a'.repeat(64) }),
  )
  vi.stubGlobal('fetch', mock)
  const result = await loadAccount(true, new AbortController().signal)
  expect(result.account.status).toBe('approved')
  expect(mock).toHaveBeenCalledTimes(1)
})
