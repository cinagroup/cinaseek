// Private, service-bound staging check. No user input or forwarding and no inference endpoint.
// Only an isolated, synthetic principal is inspected. The returned report contains no identities.
import { handleTokenRequest, tokenPrincipal } from '../../packages/workshop-backend/src/token-http.ts';
import { chatModels } from '../../packages/workshop-backend/src/token-models.ts';
import router from '../../packages/router/src/index.ts';
import { readCatalog } from '../../packages/workshop-frontend/src/features/cinatoken/catalog.ts';

const origin = 'https://seek.example';
const claims = { type: 'app', sub: 'seek-user', email: 'seek@example.invalid' };
const encoder = new TextEncoder();

export default {
  async fetch(request, env) {
    const proof = encoder.encode(request.headers.get('authorization') ?? '');
    const expected = encoder.encode('Bearer ' + env.CINASEEK_CHECK_SECRET);
    if (env.PUBLIC_BASE_URL !== origin || env.CINATOKEN_STAGING !== 'true' || !env.CINATOKEN_ADMIN || !env.CINATOKEN_PROXY ||
        request.url !== origin + '/check' || request.method !== 'GET' ||
        !env.CINASEEK_CHECK_SECRET || proof.length !== expected.length ||
        !crypto.subtle.timingSafeEqual(proof, expected)) return new Response(null, { status: 404 });
    try {
      const request = new Request(origin + '/api/token/v1/status', {
        headers: { 'cf-access-jwt-assertion': 'fixture' },
      });
      const result = await handleTokenRequest(request, env, async () => 200, async () => claims);
      if (!result.ok) throw new Error();
      const state = await result.json();
      const catalog = await router.fetch(new Request(origin + '/token-catalog/v1/models'), {
        CINATOKEN_CATALOG_ORIGIN: origin, CINATOKEN_STAGING: env.CINATOKEN_STAGING,
        CINATOKEN_CATALOG: env.CINATOKEN_PROXY,
      });
      if (!catalog.ok) throw new Error();
      const principal = await tokenPrincipal(origin, { issuer: env.CF_ACCESS_ISS, audience: env.CF_ACCESS_AUD },
        { subject: claims.sub, email: claims.email });
      const list = await chatModels(env, { principal, expiresAt: Date.now() + 30000 }, Promise.resolve([]));
      return Response.json({
        status: state.status,
        chat: state.chat === true,
        models: list.length,
        published: readCatalog(await catalog.json()).models.length,
      }, { headers: { 'Cache-Control': 'no-store' } });
    } catch {
      return new Response(null, { status: 503 });
    }
  },
};
