/** Same-origin API base, separate from the anonymous catalog. */
export const TOKEN_API = "/api/token/v1";
/** The portal is never selected by a query parameter or upstream payload. */
export const TOKEN_SITE = "https://token.cinaseek.si";
/** Public identifier for one pairing attempt and its subsequent authorization. */
export const grantId = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;

function requireValue(condition: unknown): asserts condition {
  if (!condition) throw new TypeError("Invalid CinaToken response");
}

function object(value: unknown): Record<string, unknown> {
  requireValue(value && typeof value === "object" && !Array.isArray(value));
  return value as Record<string, unknown>;
}

function string(value: unknown, max = 600) {
  requireValue(
    typeof value === "string" &&
      value.length > 0 &&
      value.length <= max &&
      Array.from(value).every(c => c.charCodeAt(0) >= 32 && c.charCodeAt(0) !== 127),
  );
  return value;
}

function currency(value: unknown) {
  requireValue(typeof value === "string" && /^[A-Z]{3}$/.test(value));
  return value;
}

function money(value: unknown) {
  if (value === null) return null;
  requireValue(typeof value === "string" && /^\d{1,16}\.\d{6}$/.test(value));
  return value;
}

/** Project allowed fields only. Unknown balances remain distinct from a zero balance. */
export function readTokenStatus(value: unknown) {
  const r = object(value);
  const { status, expiresAt, budget, type, chat } = r;
  if (status === "unlinked") return { status } as const;
  const id = string(r.id);
  requireValue(grantId.test(id));
  if (status === "unavailable") return { status, id } as const;
  requireValue(typeof expiresAt === "number" && Number.isSafeInteger(expiresAt) && expiresAt > 0);
  if (status === "pending" || status === "approved") return { status, id, expiresAt } as const;
  requireValue(
    status === "active" &&
      typeof chat === "boolean" &&
      (budget === "finite" || budget === "unlimited" || budget === "unavailable") &&
      (type === "personal" || type === "organization"),
  );
  const keyReset = r.keyReset ?? null;
  requireValue(keyReset === null || keyReset === "daily" || keyReset === "weekly" || keyReset === "monthly");
  return {
    status,
    id,
    expiresAt,
    keyReset,
    keyLimit: money(r.keyLimit ?? null),
    keyUnavailable: r.keyUnavailable === true,
    workspace: string(r.workspace),
    type,
    chat,
    budget,
    remaining: money(r.remaining),
    spent: money(r.spent),
    wallet: money(r.wallet),
    currency: currency(r.currency),
    resetAt: r.resetAt === null ? null : string(r.resetAt, 64),
  } as const;
}

/** Only the settled projection for this exact grant can populate the activity screen. */
export function readTokenUsage(value: unknown, id: string) {
  const r = object(value);
  requireValue(
    grantId.test(id) && r.id === id && r.basis === "settled" && Array.isArray(r.logs) && r.logs.length <= 50,
  );
  return {
    id,
    basis: "settled",
    currency: currency(r.currency),
    logs: r.logs.map((item: unknown) => {
      const log = object(item);
      const totalTokens = log.totalTokens;
      requireValue(typeof totalTokens === "number" && Number.isSafeInteger(totalTokens) && totalTokens >= 0);
      return {
        id: string(log.id),
        modelId: log.modelId === null ? null : string(log.modelId),
        createdAt: string(log.createdAt, 64),
        amount: money(log.amount),
        totalTokens,
        status: string(log.status, 32),
      };
    }),
  } as const;
}

/** Authorization state for the current, server-verified identity. */
export type TokenStatus = ReturnType<typeof readTokenStatus>;
/** Current workspace's recent settled charges for the linked account. */
export type TokenUsage = ReturnType<typeof readTokenUsage>;

/** Namespace reserved for paid, interactive models. Never select one as an implicit default. */
export const isTokenModel = (id: string | undefined | null): boolean => id?.startsWith("cinatoken:") ?? false;

/** Match a socket's model list to one authorization without putting its raw ID in chat history. */
export async function tokenModelPrefix(id: string): Promise<string> {
  requireValue(grantId.test(id));
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(id));
  const version = Array.from(new Uint8Array(digest, 0, 10), b => b.toString(16).padStart(2, "0")).join("");
  return "cinatoken:" + version + ":";
}

/** A null amount means this grant has no visible settlement yet. */
export function readTokenReceipt(value: unknown, id: string, operation: string) {
  const r = object(value);
  requireValue(
    grantId.test(id) &&
      grantId.test(operation) &&
      r.id === id &&
      r.operation === operation &&
      r.basis === "settled",
  );
  return {
    id,
    operation,
    basis: "settled",
    currency: currency(r.currency),
    amount: money(r.amount),
  } as const;
}
