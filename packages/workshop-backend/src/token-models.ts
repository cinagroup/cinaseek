import { grantId, isTokenModel, readTokenStatus, tokenModelPrefix } from "@gadgets/workshop-shared/cinatoken";
import type { AiChatAuthorInfo } from "@gadgets/workshop-shared/api";
import { tokenAdminEndpoint, type TokenEnv } from "./token-http.js";
import type { UserAiModelRecord, UserChatContext } from "./user.js";

const gateway = "https://api.token.cinaseek.si";
const encode = (value: string) => new TextEncoder().encode(value);
const hex = (value: ArrayBuffer) =>
  Array.from(new Uint8Array(value), (b) => b.toString(16).padStart(2, "0")).join("");

/** Held only by the verified socket and the corresponding Overseer client. */
export type TokenSession = { principal: string; expiresAt: number };
/** In-memory route for one interactive turn, never written to chat storage or provider settings. */
export type TokenModel = TokenSession & {
  id: string;
  model: string;
  contextWindow: number;
  maxTokens: number;
};
/** Independent inference opt-in. Both credentials must be provisioned and distinct. */
export type TokenModelEnv = TokenEnv & {
  CINATOKEN_PROXY?: { fetch(request: Request): Promise<Response> };
  CINATOKEN_PROXY_HTTPS?: string;
  CINASEEK_INFERENCE_SECRET?: string;
};

function config(env: TokenModelEnv, session?: TokenSession) {
  const endpoint = tokenAdminEndpoint(env);
  const { PUBLIC_BASE_URL: origin, CINASEEK_INFERENCE_SECRET: secret, CINASEEK_SERVICE_SECRET: admin } = env;
  if (
    !session ||
    Date.now() >= session.expiresAt ||
    !origin ||
    !admin ||
    !secret ||
    admin === secret ||
    !/^[!-~]{32,}$/.test(secret) ||
    !/^[!-~]{32,}$/.test(admin) ||
    !endpoint ||
    (env.CINATOKEN_STAGING !== undefined
      ? !env.CINATOKEN_PROXY || !!env.CINATOKEN_PROXY_HTTPS
      : !env.CINATOKEN_PROXY && env.CINATOKEN_PROXY_HTTPS !== gateway)
  )
    return null;
  return { origin, secret, admin, endpoint, proxy: env.CINATOKEN_STAGING ? "https://cinatoken-proxy.invalid" : gateway };
}

async function call(
  env: TokenModelEnv,
  session: TokenSession,
  id: string,
  path: "/v1/models" | "/v1/chat/completions",
  signal: AbortSignal,
  body?: string,
) {
  const cfg = config(env, session);
  if (!cfg || !grantId.test(id)) throw new Error("CinaToken authorization unavailable.");
  const method = body === undefined ? "GET" : "POST";
  const { principal } = session;
  const operation = crypto.randomUUID();
  const time = String(Date.now());
  const key = await crypto.subtle.importKey(
    "raw",
    encode(cfg.secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const message = JSON.stringify(["csk1", cfg.origin, method, path, principal, id, operation, time]);
  const signature = hex(await crypto.subtle.sign("HMAC", key, encode(message)));
  const proof = ["csk1", principal, id, operation, time, signature].join(".");
  signal.throwIfAborted();
  const req = new Request(cfg.proxy + path, {
    method,
    body,
    signal,
    redirect: "manual",
    headers: { Authorization: "Bearer " + proof, "Content-Type": "application/json" },
  });
  const result = await (env.CINATOKEN_PROXY ? env.CINATOKEN_PROXY.fetch(req) : fetch(req));
  if (
    result.status !== 200 ||
    (body !== undefined && result.headers.get("x-generation-id") !== "gen-" + operation)
  ) {
    await result.body?.cancel();
    // No upstream error payload, account data or proof can reach the transcript.
    throw new Error("CinaToken request rejected (" + result.status + "). Check access, balance and limits.");
  }
  return result;
}

async function models(env: TokenModelEnv, session: TokenSession): Promise<UserAiModelRecord[]> {
  const cfg = config(env, session);
  if (!cfg) return [];
  const signal = AbortSignal.timeout(7000);
  const req = new Request(cfg.endpoint, {
    method: "POST",
    signal,
    redirect: "manual",
    headers: { Authorization: "Bearer " + cfg.admin, "Content-Type": "application/json" },
    body: JSON.stringify({ action: "status", origin: cfg.origin, principal: session.principal }),
  });
  const response = await (env.CINATOKEN_ADMIN ? env.CINATOKEN_ADMIN.fetch(req) : fetch(req));
  if (response.status !== 200) {
    await response.body?.cancel();
    return [];
  }
  const state = readTokenStatus(await response.json());
  if (state.status !== "active" || !state.chat || state.expiresAt <= Date.now()) return [];
  const index = await call(env, session, state.id, "/v1/models", signal);
  const catalog = await index.json<{ data: unknown[] }>();
  if (!Array.isArray(catalog.data) || catalog.data.length > 5000) return [];
  const prefix = await tokenModelPrefix(state.id);
  const result: UserAiModelRecord[] = [];
  const seen = new Set<string>();
  for (const row of catalog.data) {
    if (
      !row ||
      typeof row !== "object" ||
      !("id" in row) ||
      typeof row.id !== "string" ||
      !/^[\w][\w.:~/-]{0,199}$/.test(row.id) ||
      seen.has(row.id) ||
      !("model_info" in row) ||
      !row.model_info ||
      typeof row.model_info !== "object"
    )
      continue;
    const info = row.model_info as Record<string, unknown>;
    if (
      !Array.isArray(info.inbound) ||
      !info.inbound.some((v) => v?.protocol === "openai" && v?.operation === "chat") ||
      !Array.isArray(info.input_modalities) ||
      !info.input_modalities.includes("text") ||
      !Array.isArray(info.output_modalities) ||
      !info.output_modalities.includes("text") ||
      typeof info.context_window !== "number" ||
      !Number.isSafeInteger(info.context_window) ||
      info.context_window < 8192 ||
      typeof info.max_tokens !== "number" ||
      !Number.isSafeInteger(info.max_tokens) ||
      info.max_tokens < 1
    )
      continue;
    const contextWindow = Math.min(info.context_window, 1_000_000);
    const maxTokens = Math.min(info.max_tokens, 16384, Math.floor(contextWindow / 3));
    seen.add(row.id);
    result.push({
      profile: { type: "agent", id: prefix + row.id, name: "CinaToken · " + row.id },
      // The protocol config alone contains no route or usable credential.
      config: {
        provider: "openai-compatible",
        model: row.id,
        apiToken: "",
        apiUrl: "https://cinatoken.invalid/v1",
      },
      token: { ...session, id: state.id, model: row.id, contextWindow, maxTokens },
    });
  }
  return result;
}

/** Leave ordinary providers usable if catalog discovery fails. Never expose a grant or its principal. */
export async function chatModels(
  env: TokenModelEnv,
  session: TokenSession | undefined,
  regular: Promise<AiChatAuthorInfo[]>,
) {
  const [list, token] = await Promise.all([regular, session ? models(env, session).catch(() => []) : []]);
  return [...list.filter((m) => !isTokenModel(m.id)), ...token.map((item) => item.profile)];
}

/** Re-resolve the exact chosen grant generation. Old tabs cannot switch to a new billing workspace. */
export async function chatContext(
  env: TokenModelEnv,
  session: TokenSession | undefined,
  id: string | null,
  read: (model: string | null) => Promise<UserChatContext>,
): Promise<UserChatContext> {
  if (!isTokenModel(id)) return read(id);
  const selected = session && (await models(env, session)).find((item) => item.profile.id === id);
  if (!selected)
    throw new Error("CinaToken model unavailable. Check authorization and select a model again.");
  const { profile } = await read(null);
  return { profile, aiModel: selected };
}

/** Build a clean request, pinned to the resolved model. One fetch per pi stream, including tool follow-ups. */
export function tokenFetch(env: TokenModelEnv, route: TokenModel): typeof fetch {
  let sent = false;
  return async (input, init) => {
    if (sent) throw new Error("CinaToken will not retry a request with an unknown outcome.");
    sent = true;
    const request = new Request(input, init);
    if (request.url !== "https://cinatoken.invalid/v1/chat/completions" || request.method !== "POST")
      throw new Error("Unexpected CinaToken operation.");
    const payload = await request.json<Record<string, unknown>>();
    if (payload.model !== route.model || !Array.isArray(payload.messages) || payload.stream !== true)
      throw new Error("Unexpected CinaToken model or request.");
    for (const message of payload.messages) {
      const content = message?.content;
      if (typeof content === "string" || (content == null && Array.isArray(message?.tool_calls))) continue;
      if (!Array.isArray(content) || !content.every((part) => part?.type === "text" && typeof part.text === "string"))
        throw new Error("CinaToken supports text-only conversations. Start a new chat without attachments.");
    }
    const body = JSON.stringify({
      model: route.model,
      messages: payload.messages,
      tools: payload.tools,
      tool_choice: payload.tool_choice,
      temperature: payload.temperature,
      max_tokens: route.maxTokens,
      stream: true,
      stream_options: { include_usage: true },
    });
    const result = await call(env, route, route.id, "/v1/chat/completions", request.signal, body);
    if (!result.body || !result.headers.get("content-type")?.startsWith("text/event-stream")) {
      await result.body?.cancel();
      throw new Error("CinaToken returned an invalid stream.");
    }
    return new Response(result.body, {
      headers: {
        "content-type": "text/event-stream",
        "x-generation-id": result.headers.get("x-generation-id")!,
      },
    });
  };
}
