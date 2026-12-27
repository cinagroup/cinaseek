import { afterEach, expect, it, vi } from 'vitest'
import { tokenModelPrefix } from '@gadgets/workshop-shared/cinatoken'
import { currentPaidModels } from './useCurrentModels'

const ordinary = { type: 'agent', id: 'ordinary', name: 'Local' } as const
const id = '12345678-1234-4234-a234-123456789abc'
const signal = new AbortController().signal
const status = {
  status: 'active', id, expiresAt: Date.now() + 60_000, chat: true, workspace: 'Test',
  currency: 'USD', type: 'personal', budget: 'finite', remaining: null, spent: null,
  wallet: null, resetAt: null, csrf: 'a'.repeat(64),
}

afterEach(() => vi.unstubAllGlobals())

it('does not read the account for ordinary models', async () => {
  const request = vi.fn<typeof fetch>()
  vi.stubGlobal('fetch', request)
  expect(await currentPaidModels([ordinary], signal)).toEqual([])
  expect(request).not.toHaveBeenCalled()
})

it('requires the same live grant in the socket catalog and the current browser session', async () => {
  const paid = { ...ordinary, id: await tokenModelPrefix(id) + 'text' }
  const previous = { ...ordinary, id: await tokenModelPrefix(crypto.randomUUID()) + 'text' }
  const models = [ordinary, previous, paid]
  const read = (changes: object) => {
    vi.stubGlobal('fetch', async () => Response.json({ ...status, ...changes }))
    return currentPaidModels(models, signal)
  }
  expect(await read({})).toEqual([paid])
  for (const changes of [
    { status: 'unlinked' }, { status: 'approved' }, { id: crypto.randomUUID() },
    { chat: false }, { expiresAt: Date.now() }, { keyUnavailable: true },
  ]) expect(await read(changes)).toEqual([])
  await expect(read({ csrf: null })).rejects.toThrow('Invalid session')
})
