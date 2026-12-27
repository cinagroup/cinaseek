import { expect, it } from 'vitest'
import { resolveTokenSite } from './navigation'

it('keeps the default portal and the isolated portal separate', () => {
  expect(resolveTokenSite(undefined, 'https://cinaseek.ai')).toBe('https://token.cinaseek.si')
  expect(resolveTokenSite('https://seek.example', 'https://seek.example')).toBe('https://token.seek.example')
  expect(resolveTokenSite('https://seek.example', 'https://other.example')).toBeNull()
  for (const invalid of [
    'https://cinaseek.si', 'https://cinaseek.ai', 'https://cinaseek.si.', 'https://127.0.0.1',
    'http://seek.example', 'https://user@seek.example', 'https://seek.example:443',
    'https://seek.example/path', 'https://seek.example?portal=https://other.example',
  ]) expect(resolveTokenSite(invalid, invalid)).toBeNull()
})
