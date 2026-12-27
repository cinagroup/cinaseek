import { describe, it, expect, vi } from "vitest";
import { handleTokenRequest, type TokenEnv } from "../src/token-http.js";
const base = "https://seek.example";
const path = base + "/api/token/v1/";
const id = crypto.randomUUID();
const secret = crypto.randomUUID();
const claims = { type: "app", sub: "subject", email: "account@example.com" };
const req = (name: string, csrf?: string, data?: unknown) =>
  new Request(path + name, {
    method: data ? "POST" : "GET",
    body: data && JSON.stringify(data),
    headers: {
      origin: base,
      "cf-access-jwt-assertion": "assertion",
      cookie: "secret=abcdef",
      "content-type": "application/json",
      "x-cinatoken-csrf": csrf || "",
    },
  });
function fixture() {
  const calls: Request[] = [];
  let value: unknown = { status: "unlinked", principal: "private" };
  const env: TokenEnv = {
    CF_ACCESS_AUD: "aud",
    CF_ACCESS_ISS: "https://example.cloudflareaccess.com",
    PUBLIC_BASE_URL: base,
    CINASEEK_SERVICE_SECRET: secret,
    CINATOKEN_ADMIN: {
      async fetch(request) {
        calls.push(request);
        return Response.json(value, { headers: { "set-cookie": "secret=value" } });
      },
    },
  };
  const admit = vi.fn(async () => 200 as const);
  const verify = vi.fn(async () => claims);
  const read = (request: Request) => handleTokenRequest(request, env, admit, verify);
  return {
    read,
    calls,
    admit,
    verify,
    env,
    respond: (v: unknown) => {
      value = v;
    },
  };
}
describe("CinaToken account transport", () => {
  it("keeps identity and credentials on their own side of the boundary", async () => {
    const { read, calls, admit, respond } = fixture();
    const result = await read(req("status"));
    expect(result.headers.get("set-cookie")).toBeNull();
    expect(result.headers.get("cache-control")).toContain("no-store");
    const { csrf, ...status } = await result.json<{ csrf: string }>();
    expect(status).toEqual({ status: "unlinked" });
    expect(admit).toHaveBeenCalledWith(claims.email);
    expect(calls[0].headers.get("authorization")).toBe("Bearer " + secret);
    expect(calls[0].headers.has("cookie")).toBe(false);
    expect(calls[0].headers.has("cf-access-jwt-assertion")).toBe(false);
    expect(calls[0].redirect).toBe("manual");
    expect(await calls[0].json()).toEqual({
      action: "status",
      origin: base,
      principal: expect.stringMatching(/^[a-f0-9]{64}$/),
    });
    respond({ transaction: id, token: secret });
    expect(await (await read(req("start", csrf, {}))).json()).toEqual({ transaction: id });
    respond({ ok: true, token: secret });
    expect(
      await (await read(req("complete", csrf, { id, confirmation: crypto.randomUUID() }))).json(),
    ).toEqual({ ok: true });
    expect(await (await read(req("disconnect", csrf, { id }))).json()).toEqual({ ok: true });
  });
  it("rejects wrong hosts, unauthenticated users, CSRF, identity changes and extra fields", async () => {
    const { read, calls, verify, env } = fixture();
    const { csrf } = await (await read(req("status"))).json<{ csrf: string }>();
    const post = () => req("start", csrf, {});
    for (const key of ["origin", "sec-fetch-site"]) {
      const attempt = post();
      attempt.headers.set(key, "https://other.example");
      expect((await read(attempt)).status).toBe(403);
    }
    expect((await read(req("start", "", {}))).status).toBe(403);
    expect((await read(req("start", csrf, { userId: "other" }))).status).toBe(400);
    expect((await read(req("complete", csrf, { id }))).status).toBe(400);
    expect((await read(req("usage", csrf, { id, principal: "x" }))).status).toBe(400);
    verify.mockResolvedValueOnce({ ...claims, sub: "other" });
    expect((await read(post())).status).toBe(403);
    verify.mockResolvedValueOnce({ ...claims, sub: "" });
    expect((await read(req("status"))).status).toBe(401);
    delete env.CINASEEK_SERVICE_SECRET;
    expect((await read(req("status"))).status).toBe(404);
    expect(calls).toHaveLength(1);
  });
  it("projects settled activity only for the requested authorization", async () => {
    const { read, respond } = fixture();
    const { csrf } = await (await read(req("status"))).json<{ csrf: string }>();
    const usage = () => read(req("usage", csrf, { id }));
    const record = {
      id: "gen",
      modelId: "model",
      createdAt: "2026-01-01",
      amount: "0.001000",
      totalTokens: 7,
      status: "success",
    };
    const expected = { id, basis: "settled", currency: "USD", logs: [record] };
    respond({ ...expected, logs: [{ ...record, content: "private", apiKey: "private" }] });
    expect(await (await usage()).json()).toEqual(expected);
    for (const wrong of [
      { basis: "snapshot" },
      { id: crypto.randomUUID() },
      { logs: [{ ...record, amount: -1 }] },
    ]) {
      respond({ ...expected, ...wrong });
      expect((await usage()).ok).toBe(false);
    }
  });
});

it("only discloses the settlement for the selected grant and generation", async () => {
  const { read, respond } = fixture();
  const { csrf } = await (await read(req("status"))).json<{ csrf: string }>();
  const operation = crypto.randomUUID();
  const check = () => read(req("receipt", csrf, { id, operation }));
  const receipt = { id, operation, basis: "settled", currency: "USD", amount: "0.000007" };
  respond({ ...receipt, metadata: "private" });
  expect(await (await check()).json()).toEqual(receipt);
  respond({ ...receipt, operation: crypto.randomUUID() });
  expect((await check()).ok).toBe(false);
  respond({ ...receipt, amount: null });
  expect(await (await check()).json()).toEqual({ ...receipt, amount: null });
});

it("allows staging account requests only over the isolated binding", async () => {
  const f = fixture();
  f.env.CINATOKEN_STAGING = "true";
  expect((await f.read(req("status"))).status).toBe(200);
  expect(f.calls[0].url).toBe("https://cinatoken-admin.invalid/api/integrations/cinaseek/v1");
  f.env.CINATOKEN_ADMIN_HTTPS = "https://token.cinaseek.si";
  expect((await f.read(req("status"))).status).toBe(404);
  delete f.env.CINATOKEN_ADMIN;
  expect((await f.read(req("status"))).status).toBe(404);
  expect(f.calls).toHaveLength(1);
});
