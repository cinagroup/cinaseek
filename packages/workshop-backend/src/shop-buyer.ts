import { buyerErrors, buyerResults, validBuyerInput, type BuyerAction, type BuyerPrincipal } from "@gadgets/workshop-shared/shop-buyer";
import type { CfAccessConfig, CfAccessIdentity } from "./access.js";

const failures = new Set<string>(buyerErrors);

async function hash(values: string[]) {
  const encoded = new TextEncoder().encode(JSON.stringify(values));
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", encoded));
  return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
}

async function input(request: Request) {
  if (!/^application\/json(?:;\s*charset=utf-8)?$/i.test(request.headers.get("content-type") ?? "") ||
      request.headers.has("content-encoding") || !request.body) return null;
  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: false });
  let text = "", size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 16384) {
        await reader.cancel();
        return null;
      }
      text += decoder.decode(value, { stream: true });
    }
    const body: unknown = JSON.parse(text + decoder.decode());
    if (!body || typeof body !== "object" || Array.isArray(body) ||
        Object.keys(body).some(key => !/^[a-z][a-zA-Z]{0,31}$/.test(key))) return null;
    return body;
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

/** Same-origin, verified Access session. Shop independently checks the current grant on every call. */
export async function serveBuyer(request: Request, action: BuyerAction, config: CfAccessConfig,
  identity: CfAccessIdentity, store: string, headers: HeadersInit,
  invoke: (actor: BuyerPrincipal, action: BuyerAction, body: unknown) => Promise<unknown>) {
  const fail = (status: number, error = "UNAVAILABLE") => Response.json({ error }, { headers, status });
  const assertion = request.headers.get("cf-access-jwt-assertion");
  if (!assertion) return fail(401, "LOGIN");
  const origin = new URL(request.url).origin;
  if (request.method !== (action === "account" ? "GET" : "POST")) return fail(405, "BAD_INPUT");
  const principal = await hash(["shop-v1", origin, config.issuer, config.audience, identity.subject, identity.email]);
  const hint = Array.from(identity.email)[0] + "***@" + identity.email.split("@")[1];
  const csrf = await hash(["shop-session-v1", principal, assertion]);
  if (action !== "account" && (request.headers.get("origin") !== origin ||
      request.headers.get("x-shop-csrf") !== csrf)) return fail(403, "SESSION_CHANGED");
  const body = action === "account" ? {} : await input(request);
  if (!validBuyerInput(action, body)) return fail(400, "BAD_INPUT");
  const response = await invoke({ principal, hint }, action, body);
  if (!response || typeof response !== "object") return fail(502);
  if ("error" in response) {
    const code = response.error;
    if (typeof code !== "string" || !failures.has(code)) return fail(502);
    return fail(code === "LIMITED" ? 429 : code === "BAD_INPUT" ? 400 : 409, code);
  }
  if (!("data" in response)) return fail(502);
  if (action === "account") {
    const data = buyerResults.account(response.data);
    if (data.store !== store || store === origin) return fail(502);
    return Response.json({ data, csrf }, { headers });
  }
  return Response.json({ data: buyerResults[action](response.data) }, { headers });
}
