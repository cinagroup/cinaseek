/**
 * Never forward cookies, Access assertions, query parameters, or the caller's origin.
 * The anonymous catalog lives outside Access. All private operations stay under /api.
 */
export async function publicTokenCatalog(request: Request, origin: unknown, send = fetch) {
  const url = new URL(request.url)
  if (!origin || url.origin !== origin || url.search) return new Response(null, { status: 404 })
  if (request.method !== 'GET') return new Response(null, { status: 405, headers: { Allow: 'GET' } })
  try {
    const response = await send('https://api.token.cinaseek.si/catalog/models', {
      redirect: 'manual',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(10_000),
    })
    if (
      response.status === 200 &&
      /^application\/json(?:;|$)/i.test(response.headers.get('Content-Type') ?? '')
    ) {
      return new Response(response.body, {
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'public, max-age=60, stale-while-revalidate=300',
          'X-Content-Type-Options': 'nosniff',
        },
      })
    }
    await response.body?.cancel()
  } catch {
    /* upstream unavailable */
  }
  return new Response(null, { status: 503, headers: { 'Cache-Control': 'no-store', 'Retry-After': '60' } })
}
