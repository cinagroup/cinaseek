import { expect, it, vi, afterEach } from 'vitest'
import { getStoredSelectedModel, persistSelectedModel, NO_AGENT_OPTION_VALUE } from '../../modelSelection'
afterEach(() => vi.unstubAllGlobals())
it('never picks a paid model from storage or by list order', () => {
  const paid = { type: 'agent', id: 'cinatoken:grant:model', name: 'CinaToken' } as const
  const other = { ...paid, id: 'ordinary' }
  const storage = { getItem: () => paid.id, setItem: vi.fn<Storage['setItem']>() }
  vi.stubGlobal('localStorage', storage)
  expect(getStoredSelectedModel([paid])).toBeNull()
  expect(getStoredSelectedModel([paid, other])).toBe(other.id)
  persistSelectedModel(paid.id)
  expect(storage.setItem).toHaveBeenCalledWith('lastSelectedModel', NO_AGENT_OPTION_VALUE)
})
