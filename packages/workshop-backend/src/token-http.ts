import {
  grantId,
  readTokenReceipt,
  readTokenStatus,
  readTokenUsage,
  TOKEN_SITE,
} from "@gadgets/workshop-shared/cinatoken";
import type { JWTPayload } from "jose";
import {
  getCfAccessConfig,
  getCfAccessIdentity,
  verifyCfAccessJwt,
  type CfAccessConfig,
  type CfAccessEnv,
  type CfAccessIdentity,
} from "./access.js";

/** Server-only settings. Never pass this object to a workspace or to the client. */
export type TokenEnv = CfAccessEnv & {
  PUBLIC_BASE_URL?: string;
  CINATOKEN_STAGING?: string;
  CINATOKEN_ADMIN?: { fetch(request: Request): Promise<Response> };
  CINATOKEN_ADMIN_HTTPS?: string;
  CINASEEK_SERVICE_SECRET?: string;
};

/** Isolated services use a non-routable host and must never fall back to public HTTPS. */
export function tokenAdminEndpoint(env: TokenEnv) {
  if (env.CINATOKEN_STAGING !== undefined) {
    if (env.CINATOKEN_STAGING !== "true" || !env.CINATOKEN_ADMIN || env.CINATOKEN_ADMIN_HTTPS) return null;
    return "https://cinatoken-admin.invalid/api/integrations/cinaseek/v1";
  }
  if (!env.CINATOKEN_ADMIN && env.CINATOKEN_ADMIN_HTTPS !== TOKEN_SITE) return null;
  return TOKEN_SITE + "/api/integrations/cinaseek/v1";
}

const headers = {
  "Cache-Control": "private, no-store",
  "Cross-Origin-Resource-Policy": "same-origin",
  "X-Content-Type-Options": "nosniff",
};
const error = (status: number) => Response.json({ error: status }, { status, headers });

async function hash(values: string[]) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(values)));
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Derive an opaque subject only from a verified Access identity in this exact deployment. */
export function tokenPrincipal(origin: string, config: CfAccessConfig, identity: CfAccessIdentity) {
  return hash(["cinatoken-v1", origin, config.issuer, config.audience, identity.subject, identity.email]);
}

async function body(request: Request) {
  if (request.headers.get("content-type") !== "application/json" || !request.body) return null;
  const reader = request.body.getReader();
  const bytes = new Uint8Array(512);
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (size + value.length > bytes.length) {
        await reader.cancel();
        return null;
      }
      bytes.set(value, size);
      size += value.length;
    }
    const data: unknown = JSON.parse(
      new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes.subarray(0, size)),
    );
    return data && typeof data === "object" && !Array.isArray(data)
      ? (data as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/** Authenticate every read and write. Do not proxy caller-selected paths, headers or identities. */
export async function handleTokenRequest(
  request: Request,
  env: TokenEnv,
  admit: (email: string) => Promise<200 | 403 | 429>,
  verify: (request: Request, env: CfAccessEnv) => Promise<JWTPayload | null> = verifyCfAccessJwt,
) {
  const secret = env.CINASEEK_SERVICE_SECRET;
  const binding = env.CINATOKEN_ADMIN;
  const endpoint = tokenAdminEndpoint(env);
  if (!endpoint || !secret || !/^[!-~]{32,}$/.test(secret))
    return error(404);
  const url = new URL(request.url);
  const action = /^\/api\/token\/v1\/(start|complete|disconnect|status|usage|receipt)$/.exec(
    url.pathname,
  )?.[1];
  if (!action || url.search) return error(404);
  const read = action === "status";
  if (request.method !== (read ? "GET" : "POST")) return error(405);
  if (
    url.origin !== env.PUBLIC_BASE_URL ||
    url.protocol !== "https:" ||
    (request.headers.get("origin") ?? (read ? url.origin : "")) !== url.origin ||
    (request.headers.get("sec-fetch-site") ?? "same-origin") !== "same-origin"
  )
    return error(403);

  try {
    const config = getCfAccessConfig(env);
    if (!config) return error(404);
    const assertion = request.headers.get("cf-access-jwt-assertion");
    const claims = assertion && (await verify(request, env));
    const identity = claims && getCfAccessIdentity(claims);
    if (!identity || !assertion) return error(401);
    const admitted = await admit(identity.email);
    if (admitted !== 200) return error(admitted);
    const principal = await tokenPrincipal(url.origin, config, identity);
    const csrf = await hash(["cinatoken-session-v1", principal, assertion]);
    if (!read && request.headers.get("x-cinatoken-csrf") !== csrf) return error(403);
    const input = read ? {} : await body(request);
    if (!input) return error(400);
    const { id, confirmation, operation } = input;
    const expected = read || action === "start" ? 0 : action === "complete" || action === "receipt" ? 2 : 1;
    if (
      Object.keys(input).length !== expected ||
      (expected && (typeof id !== "string" || !grantId.test(id))) ||
      (action === "receipt" && (typeof operation !== "string" || !grantId.test(operation))) ||
      (action === "complete" && (typeof confirmation !== "string" || !grantId.test(confirmation)))
    )
      return error(400);
    const upstream = new Request(endpoint, {
      method: "POST",
      redirect: "manual",
      signal: AbortSignal.timeout(12000),
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + secret },
      body: JSON.stringify({ action, origin: url.origin, principal, id, confirmation, operation }),
    });
    const result = await (binding ? binding.fetch(upstream) : fetch(upstream));
    if (result.status !== 200) {
      await result.body?.cancel();
      return error(result.status === 409 ? 409 : 502);
    }
    const value = await result.json<Record<string, unknown>>();
    const reply = (data: unknown) => Response.json(data, { headers });
    if (read) return reply({ ...readTokenStatus(value), csrf });
    if (action === "receipt" && typeof id === "string" && typeof operation === "string")
      return reply(readTokenReceipt(value, id, operation));
    if (action === "usage" && typeof id === "string") return reply(readTokenUsage(value, id));
    if (action === "start") {
      const transaction = value.transaction;
      return typeof transaction === "string" && grantId.test(transaction)
        ? reply({ transaction })
        : error(502);
    }
    return value.ok === true ? reply({ ok: true }) : error(502);
  } catch {
    return error(503);
  }
}
