import { describe, expect, it } from 'vitest';
import { parse } from 'jsonc-parser';
import router, { type Env } from '../src/index';
// Imported as text so the config-integrity tests run inside workerd without filesystem access.
import wranglerConfigText from '../wrangler.jsonc?raw';

function stubFetcher(label: string): Fetcher {
  return {
    fetch: async () => new Response(label),
  } as unknown as Fetcher;
}

function makeEnv(extra: Record<string, unknown> = {}): Env {
  return {
    WORKSHOP_BACKEND: stubFetcher('backend'),
    ...extra,
  } as Env;
}

async function route(env: Env, path: string): Promise<string> {
  const req = new Request(`https://example.com${path}`);
  const res = await router.fetch!(req, env, {} as ExecutionContext);
  return res.text();
}

describe('router fetch', () => {
  it('keeps the path and query on an alias before serving assets, catalogs or API calls', async () => {
    const env = makeEnv({
      ASSETS: stubFetcher('assets'),
      PUBLIC_BASE_URL: 'https://example.com',
      REDIRECT_HOSTS: 'old.example.com,other.example.com',
    });
    for (const path of ['/shop/guides?q=001', '/token', '/token-catalog/v1/models', '/api/session']) {
      const request = new Request('https://other.example.com' + path);
      const response = await router.fetch(request, env, {} as ExecutionContext);
      expect(response.status).toBe(308);
      expect(response.headers.get('location')).toBe('https://example.com' + path);
    }
    expect(await route(env, '/shop')).toBe('assets');
    expect(await route(env, '/api/session')).toBe('backend');
  });

  it('routes the Access login trigger, /api, and screenshot prefixes to the backend', async () => {
    const env = makeEnv({ ASSETS: stubFetcher('assets') });
    expect(await route(env, '/auth/login?returnTo=%2F')).toBe('backend');
    expect(await route(env, '/api')).toBe('backend');
    expect(await route(env, '/api/workshop')).toBe('backend');
    expect(await route(env, '/blueprint-screenshot')).toBe('backend');
    expect(await route(env, '/blueprint-screenshot/abc')).toBe('backend');
  });

  it('does not treat /api-lookalike paths as backend routes', async () => {
    const env = makeEnv({ ASSETS: stubFetcher('assets') });
    expect(await route(env, '/apiary')).toBe('assets');
    expect(await route(env, '/blueprint-screenshots')).toBe('assets');
    expect(await route(env, '/auth/logins')).toBe('assets');
  });

  it('routes /gatekeeper/<short> by scanning GATEKEEPER_* bindings', async () => {
    const env = makeEnv({
      ASSETS: stubFetcher('assets'),
      GATEKEEPER_GOOGLE: stubFetcher('google'),
      GATEKEEPER_HOMEASSISTANT: stubFetcher('homeassistant'),
    });
    expect(await route(env, '/gatekeeper/google')).toBe('google');
    expect(await route(env, '/gatekeeper/google/oauth')).toBe('google');
    expect(await route(env, '/gatekeeper/homeassistant/foo')).toBe('homeassistant');
  });

  it('maps underscores in binding names to dashes in the path', async () => {
    const env = makeEnv({
      ASSETS: stubFetcher('assets'),
      GATEKEEPER_MY_SERVICE: stubFetcher('my-service'),
    });
    expect(await route(env, '/gatekeeper/my-service')).toBe('my-service');
    expect(await route(env, '/gatekeeper/my-service/oauth')).toBe('my-service');
  });

  it('does not match gatekeeper prefixes on longer path segments', async () => {
    const env = makeEnv({
      ASSETS: stubFetcher('assets'),
      GATEKEEPER_GOOGLE: stubFetcher('google'),
    });
    expect(await route(env, '/gatekeeper/googles')).toBe('assets');
  });

  it('serves everything else from ASSETS when the binding is present', async () => {
    const env = makeEnv({ ASSETS: stubFetcher('assets') });
    expect(await route(env, '/')).toBe('assets');
    expect(await route(env, '/blueprints/123')).toBe('assets');
    expect(await route(env, '/gatekeeper/not-installed')).toBe('assets');
  });

  // Dev has no ASSETS binding: the backend serves the frontend from its own assets binding in
  // `run-local` mode, and in normal dev mode you open the Vite server on :3000 directly.
  it('falls through to the backend when ASSETS is absent', async () => {
    const env = makeEnv();
    expect(await route(env, '/')).toBe('backend');
    expect(await route(env, '/blueprints/123')).toBe('backend');
  });
});

describe('router email', () => {
  it('forwards to GATEKEEPER_EMAIL when bound', async () => {
    const received: unknown[] = [];
    const env = makeEnv({
      GATEKEEPER_EMAIL: { email: async (m: unknown) => { received.push(m); } },
    });
    const message = {} as ForwardableEmailMessage;
    await router.email!(message, env, {} as ExecutionContext);
    expect(received).toEqual([message]);
  });

  it('rejects mail when no email gatekeeper is installed', async () => {
    const rejections: string[] = [];
    const env = makeEnv();
    const message = {
      setReject: (reason: string) => { rejections.push(reason); },
    } as unknown as ForwardableEmailMessage;
    await router.email!(message, env, {} as ExecutionContext);
    expect(rejections).toHaveLength(1);
  });
});

// The deploy service renders customer instances from this config (via the release manifest), so
// the asset-routing contract must hold: worker-first prefixes cover every dynamic route, or asset
// 404 handling would swallow API and gatekeeper traffic.
describe('wrangler.jsonc contract', () => {
  const config = parse(wranglerConfigText);

  it('runs the worker first for Access login, API, screenshot, and gatekeeper prefixes', () => {
    const first: string[] = config.assets.run_worker_first;
    expect(first).toContain('/auth/login');
    expect(first).toContain('/api');
    expect(first).toContain('/api/*');
    expect(first).toContain('/blueprint-screenshot');
    expect(first).toContain('/blueprint-screenshot/*');
    expect(first).toContain('/gatekeeper/*');
  });

  it('serves the frontend as a single-page application', () => {
    expect(config.assets.not_found_handling).toBe('single-page-application');
    expect(config.assets.directory).toBe('../workshop-frontend/dist');
    expect(config.assets.binding).toBe('ASSETS');
  });

  it('binds the workshop backend', () => {
    expect(config.services).toContainEqual({
      binding: 'WORKSHOP_BACKEND',
      service: 'workshop-backend',
    });
  });
});

describe('CinaToken public catalog', () => {
  it('remains off by default and outside the SPA fallback', async () => {
    const path = '/token-catalog/v1/models';
    const env = makeEnv({ASSETS: stubFetcher('assets')});
    expect(await route(env, path)).toBe('');
    expect(configCatalogPaths()).toContain(path);
    function configCatalogPaths() { return parse(wranglerConfigText).assets.run_worker_first; }
  });

  it('only sends an anonymous GET and strips upstream cookies', async () => {
    const {publicTokenCatalog} = await import('../src/token-catalog');
    const origin = 'https://seek.example';
    const target = origin + '/token-catalog/v1/models';
    const req = new Request(target, {headers: {Cookie: 'private', Authorization: 'private'}});
    const send: typeof fetch = async (url, options) => {
      expect(String(url)).toEqual('https://api.token.cinaseek.si/catalog/models');
      expect(options?.headers).toEqual({Accept: 'application/json'});
      expect(options?.redirect).toBe('manual');
      return Response.json({data: []}, {headers: {'Set-Cookie': 'forbidden'}});
    };
    const response = await publicTokenCatalog(req, origin, send);
    expect(response.status).toBe(200);
    expect(response.headers.get('Set-Cookie')).toBeNull();
    expect((await publicTokenCatalog(req, undefined, send)).status).toBe(404);
    expect((await publicTokenCatalog(req, 'https://other.example', send)).status).toBe(404);
    expect((await publicTokenCatalog(new Request(target + '?key=x'), origin, send)).status).toBe(404);
    expect((await publicTokenCatalog(new Request(target, {method: 'POST'}), origin, send)).status).toBe(405);
    expect((await publicTokenCatalog(req, origin, async () => new Response('<html>'))).status).toBe(503);
  });
});

describe("isolated CinaToken catalog", () => {
  const origin = "https://seek.example";
  const request = () => new Request(origin + "/token-catalog/v1/models", {
    headers: {"cf-access-jwt-assertion":"private", authorization:"private", cookie:"private"},
  });
  it("uses the bound proxy exclusively and sends only anonymous requests", async () => {
    const calls: Request[] = [];
    const binding = {fetch: async (url: string, init: RequestInit) => {
      calls.push(new Request(url, init));
      return Response.json({models:[]}, {headers:{"set-cookie":"forbidden"}});
    }};
    const base = {CINATOKEN_CATALOG_ORIGIN:origin,CINATOKEN_STAGING:"true",CINATOKEN_CATALOG:binding};
    const response = await router.fetch(request(),makeEnv(base),{} as ExecutionContext);
    expect(response.status).toBe(200);
    expect(response.headers.has("set-cookie")).toBe(false);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("https://cinatoken-proxy.invalid/catalog/models");
    expect(Array.from(calls[0].headers.entries())).toEqual([["accept","application/json"]]);
    expect(calls[0].redirect).toBe("manual");
    for(const change of [{CINATOKEN_CATALOG:undefined},{CINATOKEN_STAGING:undefined},
        {CINATOKEN_STAGING:"false"},{CINATOKEN_CATALOG:{fetch:async()=>{throw new Error()}}}]){
      expect((await router.fetch(request(),makeEnv({...base,...change}),{} as ExecutionContext)).status).toBe(503);
    }
    expect(calls).toHaveLength(1);
  });
});
