import { describe, expect, it } from 'vitest'
import { matchingModels, rate, readCatalog, validateFilters } from './catalog'

const model = {
  id: 'demo/model-a',
  vendor: 'Demo',
  slug: '~bW9kZWw',
  display_name: 'Demo Prime',
  description: null,
  context_window: 32000,
  max_tokens: 2048,
  protocols: ['openai'],
  route_groups: ['default'],
  input_modalities: ['text'],
  output_modalities: ['text'],
  pricing_profile: null,
}
const catalog = {
  object: 'list',
  data: [model],
  generated_at: '2026-12-01T00:00:00Z',
  billing_currency: 'USD',
}
const project = (extra: Record<string, unknown>) =>
  readCatalog({ ...catalog, data: [{ ...model, ...extra }] }).models[0]

describe('public catalog', () => {
  it('accepts an empty catalog and never projects unknown private fields', () => {
    expect(readCatalog({ ...catalog, data: [] }).models).toEqual([])
    expect(project({ api_key: 'private' })).not.toHaveProperty('api_key')
    expect(project({}).tiers).toEqual([])
  })
  it('rejects invalid metadata, duplicate rows and ambiguous detail paths', () => {
    for (const extra of [
      { billing_currency: 'bad' },
      { generated_at: 'bad' },
      { data: [model, model] },
      { data: null },
    ])
      expect(() => readCatalog({ ...catalog, ...extra })).toThrow('Invalid public model catalog')
    for (const extra of [
      { slug: '..' },
      { vendor: '../private' },
      { vendor: 'a\u001fb' },
      { vendor: 'a\\b' },
      { context_window: -1 },
      { protocols: [1] },
    ])
      expect(() => project(extra)).toThrow('Invalid public model catalog')
  })
  it('keeps the catalog unit, true zero, unknown and fractional prices distinct', () => {
    const tiers = [{ upto: null, input_price: -1, output_price: 0 }]
    expect(project({ pricing_profile: { tiers } }).tiers).toEqual([{ upto: null, input: null, output: 0 }])
    expect(project({ pricing_profile: { tiers, image_billing_mode: 'per_image' } }).tiers).toEqual([])
    expect(rate(null, 'USD', 'en')).toBe('—')
    expect(rate(0.00000001, 'USD', 'en')).not.toEqual(rate(0, 'USD', 'en'))
  })
  it('intersects filters and ignores unrecognized categories and external URL parameters', () => {
    const items = [project({}), project({ id: 'other', vendor: 'B', output_modalities: ['image'] })]
    const filters = validateFilters({ q: 'PRIME', vendor: 'Demo', kind: 'text', next: 'https://untrusted' })
    expect(matchingModels(items, filters)).toEqual([items[0]])
    expect(matchingModels(items, { ...filters, kind: 'image' })).toHaveLength(0)
    expect(matchingModels(items, { q: 'MODEL-A' })).toEqual([items[0]])
    expect(validateFilters({ kind: 'private', key: 'x' })).toEqual({})
  })
})

it('preserves the price units of audio, input images and quality-specific rates', () => {
  const price = (profile: Record<string, unknown>) =>
    project({ pricing_profile: { tiers: [], ...profile } }).mediaRates
  expect(
    price({
      image_billing_mode: 'per_image',
      image: { default: 0.1, by_quality: { hd: 0.3 }, input: { default: 0 } },
    }),
  ).toEqual([
    { unit: 'perImage', price: 0.1 },
    { unit: 'perImage', variant: 'hd', price: 0.3 },
    { unit: 'inputImage', price: 0 },
  ])
  expect(
    price({ audio_billing_mode: 'per_second', audio: { price_per_second: 1e-9, minimum_seconds: 1.5 } }),
  ).toEqual([{ unit: 'perSecond', price: 1e-9, minimum: 1.5 }])
})
