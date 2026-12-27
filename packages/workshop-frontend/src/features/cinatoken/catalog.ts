/**
 * Anonymous /catalog/models only. Never mix account-specific price or route overrides into this cache.
 */
export const kinds = ['all', 'text', 'image', 'audio', 'embedding'] as const
type Kind = (typeof kinds)[number]

function invalid(): never {
  throw new Error('Invalid public model catalog')
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return invalid()
  return value as Record<string, unknown>
}

function text(value: unknown, max = 2000): string {
  return typeof value === 'string' && value.trim() && value.length <= max ? value : invalid()
}

function strings(value: unknown): string[] {
  if (value === null) return []
  return Array.isArray(value) && value.length <= 2048 ? value.map((entry) => text(entry)) : invalid()
}

function limit(value: unknown) {
  return value === null || (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0)
    ? value
    : invalid()
}

function amount(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null
}

function prices(value: unknown) {
  if (value === null) return []
  const row = record(value)
  // Fixed media rates cannot be accurately represented as per-million token rates.
  if (
    row.image_billing_mode === 'per_image' ||
    ['per_character', 'per_second'].includes(String(row.audio_billing_mode))
  )
    return []
  if (!Array.isArray(row.tiers) || row.tiers.length > 1024) return invalid()
  return row.tiers.map((item) => {
    const tier = record(item)
    return { upto: limit(tier.upto), input: amount(tier.input_price), output: amount(tier.output_price) }
  })
}

type MediaRate = {
  unit: 'perImage' | 'inputImage' | 'perSecond' | 'perCharacter'
  price: number
  variant?: string
  minimum?: number
}

function mediaPrices(value: unknown): MediaRate[] {
  if (!value) return []
  const profile = record(value)
  const result: MediaRate[] = []
  if (profile.image_billing_mode === 'per_image' && profile.image) {
    const output = record(profile.image)
    for (const [unit, prices] of [
      ['perImage', output],
      ['inputImage', output.input],
    ] as const) {
      if (!prices) continue
      const data = record(prices)
      const price = amount(data.default)
      if (price !== null) result.push({ unit, price })
      for (const key of ['by_quality', 'by_size', 'by_quality_size']) {
        if (!data[key]) continue
        const variants = Object.entries(record(data[key]))
        if (variants.length > 1024) return invalid()
        for (const [name, raw] of variants) {
          const cost = amount(raw)
          if (cost !== null) result.push({ unit, price: cost, variant: text(name, 256) })
        }
      }
    }
  }
  if (
    profile.audio &&
    (profile.audio_billing_mode === 'per_second' || profile.audio_billing_mode === 'per_character')
  ) {
    const audio = record(profile.audio)
    const seconds = profile.audio_billing_mode === 'per_second'
    const price = amount(seconds ? audio.price_per_second : audio.price_per_character)
    const minimum = amount(seconds ? audio.minimum_seconds : audio.minimum_characters)
    if (price !== null)
      result.push({ unit: seconds ? 'perSecond' : 'perCharacter', price, minimum: minimum ?? undefined })
  }
  return result
}

function readModel(value: unknown) {
  const row = record(value)
  const vendor = text(row.vendor, 80)
  const slug = text(row.slug, 256)
  if (
    !/^[\w.:~-]+$/.test(slug) ||
    [slug, vendor].some(
      (segment) =>
        segment === '.' ||
        segment === '..' ||
        /[/\\?#]/.test(segment) ||
        [...segment].some((char) => char.charCodeAt(0) < 32),
    )
  )
    return invalid()
  const id = text(row.id)
  const input = strings(row.input_modalities)
  const output = strings(row.output_modalities)
  return {
    id,
    vendor,
    slug,
    input,
    output,
    name: typeof row.display_name === 'string' && row.display_name.trim() ? text(row.display_name) : id,
    description: typeof row.description === 'string' ? row.description.slice(0, 100_000) : '',
    context: limit(row.context_window),
    maxTokens: limit(row.max_tokens),
    protocols: strings(row.protocols),
    groups: strings(row.route_groups),
    tiers: prices(row.pricing_profile),
    mediaRates: mediaPrices(row.pricing_profile),
  }
}

export type PublicModel = ReturnType<typeof readModel>

export function readCatalog(value: unknown) {
  const row = record(value)
  const currency = text(row.billing_currency, 3)
  const generatedAt = text(row.generated_at, 64)
  if (
    !/^[A-Z]{3}$/.test(currency) ||
    !Number.isFinite(Date.parse(generatedAt)) ||
    row.object !== 'list' ||
    !Array.isArray(row.data) ||
    row.data.length > 5000
  )
    return invalid()
  const models = row.data.map(readModel)
  const paths = new Set(models.map((item) => item.vendor + '/' + item.slug))
  if (paths.size !== models.length || new Set(models.map((item) => item.id)).size !== models.length)
    return invalid()
  return { models, currency, generatedAt }
}

export type Catalog = ReturnType<typeof readCatalog>

export function validateFilters(input: Record<string, unknown>) {
  const kind = kinds.find((entry) => entry === input.kind)
  const q = typeof input.q === 'string' || typeof input.q === 'number' ? String(input.q).slice(0, 96) : ''
  const vendor =
    typeof input.vendor === 'string' || typeof input.vendor === 'number'
      ? String(input.vendor).slice(0, 80)
      : ''
  return { ...(q && { q }), ...(vendor && { vendor }), ...(kind && kind !== 'all' && { kind }) }
}

export function matchingModels(
  models: PublicModel[],
  { q, vendor, kind }: { q?: string; vendor?: string; kind?: Kind },
) {
  const term = q?.trim().toLowerCase()
  return models.filter(
    (model) =>
      (!vendor || vendor === model.vendor) &&
      (!term || [model.name, model.vendor, model.id].some((v) => v.toLowerCase().includes(term))) &&
      (!kind ||
        kind === 'all' ||
        model.output.includes(kind) ||
        (kind === 'audio' &&
          (model.input.includes('audio') ||
            model.output.some((m) => m === 'speech' || m === 'transcription'))) ||
        (kind === 'embedding' && model.output.includes('embeddings'))),
  )
}

export const rate = (amount: number | null, currency: string, locale: string) =>
  amount === null
    ? '—'
    : new Intl.NumberFormat(locale, {
        style: 'currency',
        currency,
        ...(amount && amount < 0.000001 ? { maximumSignificantDigits: 6 } : { maximumFractionDigits: 8 }),
      }).format(amount)
